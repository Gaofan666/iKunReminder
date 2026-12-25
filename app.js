/* =========================================================================
   别感冒 · 喝水休息提醒器
   纯前端实现：计时 / 提醒 / 音效 / 语音 / Canvas 别感冒动画
   所有美术与音乐均由代码实时绘制与合成（原创），无任何外部素材与依赖
   ========================================================================= */
(function () {
  'use strict';

  /* ---------------- 角色绘制 / 皮肤 / 音效：都在 pet-draw.js 里（桌面宠物窗共用同一份） */
  const PETDRAW = window.kunkunPet;
  const Kunkun = PETDRAW.Kunkun;
  const Sound = PETDRAW.Sound;
  const skinState = PETDRAW.skin;
  const drawFigure = PETDRAW.drawFigure;
  const drawLeg = PETDRAW.drawLeg;
  const drawChickHead = PETDRAW.drawChickHead;
  const linGrad = PETDRAW.linGrad;
  const roundRect = PETDRAW.roundRect;
  const segment = PETDRAW.segment;
  const ikArm = PETDRAW.ikArm;
  /* 皮肤「取列表 / 载入」要调主进程桥，放在 skin-picker.js */
  const SKINPICK = window.kunkunSkinPicker;
  /* 科研动态页的界面逻辑放在 arxiv-ui.js（抓取/存库在主进程里） */
  const ARXIVUI = window.kunkunArxivUI;

  /* ------------------------------------------------------------------ 常量 */
  const RING_C = 2 * Math.PI * 52;          // 进度环周长
  const SNOOZE_SEC = 5 * 60;                // 稍后提醒 = 5 分钟
  const STORE_KEY = {
    settings: 'kunkun.settings.v1',
    stats: 'kunkun.stats.v1',
    todos: 'kunkun.todos.v1',               // 备忘录 + 待办（一次存，省得两套版本号）
    cats: 'kunkun.cats.v1',                 // 分类表（待办和备忘共用一套）
    ui: 'kunkun.ui.v1',                     // 界面偏好（当前标签页、设置项）
    diary: 'kunkun.diary.v1'                // 日记：{ 'yyyy-mm-dd': '正文' }，一天一篇
  };

  /* 提醒事项的候选配色（夏日：晴空蓝 / 草绿 / 阳光黄 / 湖水青 …） */
  const PALETTE = ['#4A9BD4', '#6FB56B', '#E8B843', '#3E9AA8', '#7FA8D9', '#8FBF6A', '#D9A15F', '#5FB3A8'];

  /* 新建提醒时可选的图标 */
  const EMOJI_PICK = ['💧', '🛋️', '💊', '🏃', '🧘', '👀', '🍎', '☕', '🚶', '🧴', '🦷', '🐣'];

  /* 内置的两条提醒（用户还能自己加） */
  function defaultItems() {
    return [
      {
        id: 'water', name: '喝水', emoji: '💧', minutes: 45, enabled: true,
        color: PALETTE[0], goal: 8,
        title: '该喝水啦！',
        desc: '咕嘟咕嘟～ 补充水分，大脑转得更快，皮肤也会谢谢你。',
        done: '我喝了 💧',
        voice: '该喝水啦，快喝一杯水吧'
      },
      {
        id: 'rest', name: '休息', emoji: '🛋️', minutes: 60, enabled: true,
        color: PALETTE[1], goal: 6,
        title: '该休息啦！',
        desc: '站起来走两步，看看远处，让眼睛和颈椎放个假。',
        done: '我休息了 🛋️',
        voice: '该休息啦，起来活动一下'
      }
    ];
  }

  /* 十二时辰 · 子午流注：每个时辰哪条经络当令、这段时间该怎么照顾自己 */
  const SHICHEN = [
    { name: '子时', from: 23, to: 1,  label: '23:00 - 01:00', meridian: '胆经',   tag: '睡觉', tip: '该睡了。胆经当令，熬夜最耗胆气，尽量 23 点前躺下。' },
    { name: '丑时', from: 1,  to: 3,  label: '01:00 - 03:00', meridian: '肝经',   tag: '睡觉', tip: '深睡养肝。肝在这时候解毒藏血，别熬夜、别喝酒。' },
    { name: '寅时', from: 3,  to: 5,  label: '03:00 - 05:00', meridian: '肺经',   tag: '睡觉', tip: '熟睡时段。肺经当令，保持睡眠，别起身活动。' },
    { name: '卯时', from: 5,  to: 7,  label: '05:00 - 07:00', meridian: '大肠经', tag: '喝水', tip: '起床先喝一杯温水，帮肠道动起来，顺便养成排便习惯。' },
    { name: '辰时', from: 7,  to: 9,  label: '07:00 - 09:00', meridian: '胃经',   tag: '早餐', tip: '该吃早饭了。胃经当令，吃点温热的，别空着肚子出门。' },
    { name: '巳时', from: 9,  to: 11, label: '09:00 - 11:00', meridian: '脾经',   tag: '锻炼', tip: '一天里精力最好的时候。适合专注干活，每小时起来动一动。' },
    { name: '午时', from: 11, to: 13, label: '11:00 - 13:00', meridian: '心经',   tag: '午休', tip: '吃午饭，饭后小睡 15～30 分钟，养心安神。' },
    { name: '未时', from: 13, to: 15, label: '13:00 - 15:00', meridian: '小肠经', tag: '喝水', tip: '小肠经当令，多喝水帮助吸收营养，别一直坐着。' },
    { name: '申时', from: 15, to: 17, label: '15:00 - 17:00', meridian: '膀胱经', tag: '喝水', tip: '补水黄金期。多喝水、多走动，犯困就起来拉伸一下。' },
    { name: '酉时', from: 17, to: 19, label: '17:00 - 19:00', meridian: '肾经',   tag: '喝水', tip: '肾经当令。适量喝水、别憋尿，晚饭别吃太咸。' },
    { name: '戌时', from: 19, to: 21, label: '19:00 - 21:00', meridian: '心包经', tag: '散步', tip: '散散步、听听音乐放松一下，别做剧烈运动，也别再喝咖啡。' },
    { name: '亥时', from: 21, to: 23, label: '21:00 - 23:00', meridian: '三焦经', tag: '睡觉', tip: '准备睡觉：少喝水免得夜里起夜，放下手机，泡个脚。' }
  ];

  /* ------------------------------------------------------------ 今日黄历
     日柱用儒略日推算：干支序 = (JDN + 49) % 60
     已用真实黄历反查校验：2000-01-01 → 己卯年 丙子月 戊午日（破日）
     以及 2026-09-15 → 丙午年 丁酉月 壬辰日，本程序算出的结果完全一致。 */
  const GAN = ['甲', '乙', '丙', '丁', '戊', '己', '庚', '辛', '壬', '癸'];
  const ZHI = ['子', '丑', '寅', '卯', '辰', '巳', '午', '未', '申', '酉', '戌', '亥'];

  /* 建除十二神及其传统宜忌 */
  const JIANCHU = [
    { name: '建', yi: '出行 · 上任 · 祈福 · 求嗣', ji: '动土 · 开仓 · 掘井' },
    { name: '除', yi: '扫舍 · 疗病 · 除服 · 祭祀', ji: '出行 · 赴任 · 求财' },
    { name: '满', yi: '祈福 · 结亲 · 开市 · 立契', ji: '服药 · 栽种 · 上任' },
    { name: '平', yi: '修整 · 涂泥 · 平治道涂', ji: '祈福 · 求嗣 · 开市' },
    { name: '定', yi: '嫁娶 · 开市 · 立契 · 入学', ji: '诉讼 · 出行 · 搬迁' },
    { name: '执', yi: '嫁娶 · 祈福 · 立约 · 捕捉', ji: '开市 · 出财 · 搬家' },
    { name: '破', yi: '破屋 · 求医 · 治病除灾', ji: '嫁娶 · 开市 · 动土' },
    { name: '危', yi: '祭祀 · 安床 · 祈福', ji: '登高 · 行船 · 远行' },
    { name: '成', yi: '嫁娶 · 开市 · 入学 · 立约', ji: '诉讼 · 破土' },
    { name: '收', yi: '收纳 · 进财 · 纳畜', ji: '开仓 · 出行 · 安葬' },
    { name: '开', yi: '祈福 · 开市 · 入学 · 动土', ji: '安葬 · 破土' },
    { name: '闭', yi: '筑堤 · 修造 · 安葬', ji: '开市 · 出行 · 求医' }
  ];

  /* 十二个「节」的近似交节日期（用于定月支，误差 ±1 天） */
  const JIE = [
    { m: 1, d: 6, zhi: 1, name: '小寒' },
    { m: 2, d: 4, zhi: 2, name: '立春' },
    { m: 3, d: 6, zhi: 3, name: '惊蛰' },
    { m: 4, d: 5, zhi: 4, name: '清明' },
    { m: 5, d: 6, zhi: 5, name: '立夏' },
    { m: 6, d: 6, zhi: 6, name: '芒种' },
    { m: 7, d: 7, zhi: 7, name: '小暑' },
    { m: 8, d: 8, zhi: 8, name: '立秋' },
    { m: 9, d: 8, zhi: 9, name: '白露' },
    { m: 10, d: 8, zhi: 10, name: '寒露' },
    { m: 11, d: 7, zhi: 11, name: '立冬' },
    { m: 12, d: 7, zhi: 0, name: '大雪' }
  ];

  /* 五虎遁：甲己起丙寅，乙庚起戊寅，丙辛起庚寅，丁壬起壬寅，戊癸起甲寅 */
  const MONTH_START_GAN = [2, 4, 6, 8, 0];

  function jdnOf(y, m, d) {
    const a = Math.floor((14 - m) / 12);
    const yy = y + 4800 - a;
    const mm = m + 12 * a - 3;
    return d + Math.floor((153 * mm + 2) / 5) + 365 * yy +
      Math.floor(yy / 4) - Math.floor(yy / 100) + Math.floor(yy / 400) - 32045;
  }

  function ganzhiName(idx) {
    const i = ((idx % 60) + 60) % 60;
    return GAN[i % 10] + ZHI[i % 12];
  }

  function almanacOf(date) {
    const d = date || new Date();
    const y = d.getFullYear(), m = d.getMonth() + 1, day = d.getDate();

    /* 年柱：立春（约 2/4）前算上一年 */
    const yBase = (m < 2 || (m === 2 && day < 4)) ? y - 1 : y;
    const yearIdx = (((yBase - 4) % 60) + 60) % 60;

    /* 月支：找最近一个已过的节 */
    let zhi = 0, jieName = '大雪';
    for (let i = JIE.length - 1; i >= 0; i--) {
      if (m > JIE[i].m || (m === JIE[i].m && day >= JIE[i].d)) {
        zhi = JIE[i].zhi; jieName = JIE[i].name; break;
      }
    }
    const yearGan = yearIdx % 10;
    const monthGan = (MONTH_START_GAN[yearGan % 5] + (((zhi - 2) % 12) + 12) % 12) % 10;
    /* 天干月干 + 地支 zhi 在六十甲子里的序号 */
    let monthIdx = 0;
    for (let i = 0; i < 60; i++) {
      if (i % 10 === monthGan && i % 12 === zhi) { monthIdx = i; break; }
    }

    /* 日柱 */
    const dayIdx = ((jdnOf(y, m, day) + 49) % 60 + 60) % 60;

    /* 建除：月建上起建 —— 日支与月支相同者为「建」 */
    const jc = (((dayIdx % 12) - zhi) % 12 + 12) % 12;

    return {
      year: ganzhiName(yearIdx),
      month: ganzhiName(monthIdx),
      day: ganzhiName(dayIdx),
      zhi: zhi,
      jie: jieName,
      jc: JIANCHU[jc],
      dateText: y + '年' + m + '月' + day + '日'
    };
  }

  /* ------------------------------------------------------------------ 状态 */
  const settings = {
    items: defaultItems(),     // 提醒事项列表（用户可增删改）
    sound: true,
    music: true,               // 提醒时播一段音乐（语音播报结束后 3 秒开始，放完就停）
    musicSrc: '',              // 用户自选的音乐文件绝对路径；空串 = 用打包进来的 assets/music.mp3
    todoSound: '',             // 待办/备忘到点的提示音（本地音乐文件路径）；空串 = 内置默认小旋律
    speech: true,
    petSize: 'max',            // 桌面宠物大小：max 迷你 / mid 小小 / min 超小
    petOn: false,              // 桌面宠物是否显示（独立小窗，可与主界面同时存在）
    petTop: false,             // 桌宠是否「始终最前」（默认关：保持系统原本的置顶规则）
    bubbleSec: 3,              // 桌宠说话的气泡显示几秒后自动收起（默认 3 秒，设置里可调）
    calOn: false,              // 桌面日历是否显示（独立小窗，可与主界面同时存在）
    calTheme: 'light',         // 桌面日历主题：light / dark
    calOpacity: 97,            // 桌面日历卡片不透明度（35~100，只影响底色）
    calScale: 1,               // 桌面日历缩放（0.8~1.5，日历头部 −/＋ 调）
    calLocked: false,          // 桌面日历是否固定（固定后不能拖动、不能点开某天）
    skin: '__default',         // 宠物形象：__default = 代码手绘，其余为 skins/ 里的皮肤
    diaryFont: 16,             // 日记正文/输入框的字号（页面上 A−/A+ 可调 12~24）
  };
  const PET_SIZE_KEYS = ['max', 'mid', 'min'];

  const rt = {
    running: true,
    alertId: null,             // 正在弹提醒的那条事项 id
    sleeping: false,           // 电脑睡眠 / 息屏时自动暂停计时
    timers: {}                 // id -> { remaining, total }
  };

  let stats = { date: '', counts: {} };
  let moodTimer = null;

  /* ------------------------------------------------ 备忘 / 待办 / 界面偏好
     memos：{ id, text, done, at, dueAt, remindBefore, remindEvery, remindAt }
       dueAt        截止时间（毫秒时间戳）；0 = 无限期（不提醒）
       remindBefore 截止前提前多久开始提醒（毫秒）
       remindEvery  开始后每隔多久提醒一次（毫秒）；0 = 只在开始点提醒一次
       remindAt     下次该提醒的时间（毫秒）；0 = 不再提醒
     todos：{ id, text, done, at, dueAt, notify, remindAt, prio }
       dueAt    用户设的提醒时间（毫秒时间戳）
       remindAt 下次该弹提醒的时间；snooze 会把它往后推，程序重开时它可能已经过期
       prio     优先级：high / mid / low（桌面日历按它上色），缺省 mid
     两者都存在 STORE_KEY.todos 里，一次读写。 */
  let memos = [];
  let todos = [];
  /* 日记：一天一篇，{ 'yyyy-mm-dd': '正文' }。
     只有写了内容的日子才留键（写空 = 删掉那天），所以「写过的日子」= 有键的日子。 */
  let diary = {};
  let diaryEditKey = '';        // 正在编辑的那天（点旧日记进去改的时候用）
  let diarySaveTimer = null;
  let diaryDayKey = '';         // 「今天」是哪天 —— 用来发现跨天（跨了就把今天的卡片换掉）
  /* 优先级三档：桌面日历里用三种颜色画格子里的待办条 */
  const PRIO_KEYS = ['high', 'mid', 'low'];
  const PRIO_LABEL = { high: '高', mid: '中', low: '低' };
  function normPrio(p) { return PRIO_KEYS.indexOf(p) >= 0 ? p : 'mid'; }
  function prioRank(p) { const i = PRIO_KEYS.indexOf(normPrio(p)); return i < 0 ? 1 : i; }

  /* ------------------------------------------------------------- 重复规则
     待办上挂一个 repeat：null = 不重复。四种：
       { kind:'daily' }
       { kind:'weekly',  days:[1,3,5] }        周几，1=周一 … 7=周日，可多选
       { kind:'monthly', mode:'day',  day:31 } 每月几号（短月【跳过】，和 iCalendar/Google 日历一致）
       { kind:'monthly', mode:'last' }         每月最后一天（要每月都提醒就选这个）
       { kind:'yearly',  mon:10, day:1 }       每年同月同日（2/29 平年跳过）
     为什么短月跳过而不是顺延到 28 号：顺延会让「1月31日」和「2月28日」两个不同含义的日子
     混在一起，3 月又跳回 31 号，节奏是乱的 —— 主流做法都是跳过 + 单独给「最后一天」。 */
  const DOW_LABEL = ['', '一', '二', '三', '四', '五', '六', '日'];

  function daysInMonth(y, m) { return new Date(y, m + 1, 0).getDate(); }
  function isoDow(d) { return ((d.getDay() + 6) % 7) + 1; }   // 1=周一 … 7=周日

  /* 把存下来的重复配置洗干净；坏的/认不出来的一律当「不重复」 */
  function normRepeat(r) {
    if (!r || typeof r !== 'object') return null;
    const kind = r.kind;
    if (kind === 'daily') return { kind: 'daily' };
    /* 每隔 N 天（按天数滚动，不看「几号」）：流量套餐、按月清零这类周期用它更准 ——
       「每月 30 号」会随月份长短漂，而「每隔 30 天」永远是上一次之后第 30 天。 */
    if (kind === 'every') {
      const days = Math.round(+r.days);
      if (days >= 1 && days <= 365) return { kind: 'every', days: days };
      return null;
    }
    if (kind === 'weekly') {
      const days = Array.isArray(r.days)
        ? r.days.map(function (n) { return Math.round(+n); })
          .filter(function (n, i, a) { return n >= 1 && n <= 7 && a.indexOf(n) === i; })
          .sort(function (a, b) { return a - b; })
        : [];
      return days.length ? { kind: 'weekly', days: days } : null;
    }
    if (kind === 'monthly') {
      if (r.mode === 'last') return { kind: 'monthly', mode: 'last' };
      const day = Math.round(+r.day);
      if (day >= 1 && day <= 31) return { kind: 'monthly', mode: 'day', day: day };
      return null;
    }
    if (kind === 'yearly') {
      const mon = Math.round(+r.mon), day = Math.round(+r.day);
      if (mon >= 1 && mon <= 12 && day >= 1 && day <= 31) {
        return { kind: 'yearly', mon: mon, day: day };
      }
      return null;
    }
    return null;
  }

  /* 一句话说清这个规则（列表小标签、日历清单、设置提示都用它） */
  function repeatLabel(r) {
    const rep = normRepeat(r);
    if (!rep) return '';
    if (rep.kind === 'daily') return '每天';
    if (rep.kind === 'every') return '每隔 ' + rep.days + ' 天';
    if (rep.kind === 'weekly') {
      return '每周' + rep.days.map(function (d) { return DOW_LABEL[d]; }).join('、');
    }
    if (rep.kind === 'monthly') {
      return rep.mode === 'last' ? '每月最后一天' : ('每月 ' + rep.day + ' 号');
    }
    return '每年 ' + rep.mon + ' 月 ' + rep.day + ' 日';
  }

  /* 把时间部分（时分秒）从 oldMs 挪到另一个日期上 —— 重复只换日子，时刻不变 */
  function withSameTime(ms, y, m, d) {
    const o = new Date(ms);
    return new Date(y, m, d, o.getHours(), o.getMinutes(), o.getSeconds(), 0).getTime();
  }

  /* 下一期：从 fromMs 往后找第一个「符合规则」的日子。
     · 短月/2月29 这类不存在的日子直接跳过（iCalendar 的规矩）
     · notBefore 表示「不能早于这个时刻」：完成得晚时一次跳到还没过的那一期，
       免得刚勾完就立刻又提醒你（逾期也有个限度） */
  function nextOccurrence(fromMs, r, notBefore) {
    const rep = normRepeat(r);
    if (!rep) return 0;
    const floor = Math.max(fromMs + 1000, +notBefore || 0);
    const base = new Date(fromMs);

    if (rep.kind === 'daily') {
      let t = withSameTime(fromMs, base.getFullYear(), base.getMonth(), base.getDate() + 1);
      let guard = 0;
      while (t < floor && guard++ < 4000) {
        const d = new Date(t);
        t = withSameTime(fromMs, d.getFullYear(), d.getMonth(), d.getDate() + 1);
      }
      return t;
    }

    if (rep.kind === 'every') {
      /* 每隔 N 天：一期一期往后滚（时刻保持不变），一次跳够 floor ——
         程序关了很久再打开时，直接落到还没过的那一期，不会连着补一堆提醒。 */
      let t = fromMs, guard = 0;
      do {
        const d = new Date(t);
        t = withSameTime(fromMs, d.getFullYear(), d.getMonth(), d.getDate() + rep.days);
      } while (t < floor && guard++ < 4000);
      return t >= floor ? t : 0;
    }

    if (rep.kind === 'weekly') {
      /* 从第二天起一天天找，最多找 8 周（同一星期几最多 7 天出现一次） */
      for (let i = 1; i <= 7 * 8; i++) {
        const d = new Date(base.getFullYear(), base.getMonth(), base.getDate() + i);
        if (rep.days.indexOf(isoDow(d)) >= 0) {
          const t = withSameTime(fromMs, d.getFullYear(), d.getMonth(), d.getDate());
          if (t >= floor) return t;
        }
      }
      return 0;
    }

    if (rep.kind === 'monthly') {
      /* 往后 24 个月里找（每个月最多试一次，31 号在短月里会被跳过） */
      for (let i = 1; i <= 24; i++) {
        const y = base.getFullYear(), m = base.getMonth() + i;
        const yy = y + Math.floor(m / 12), mm = ((m % 12) + 12) % 12;
        const last = daysInMonth(yy, mm);
        const day = rep.mode === 'last' ? last : rep.day;
        if (day > last) continue;                     // 短月没有这一天 → 跳过
        const t = withSameTime(fromMs, yy, mm, day);
        if (t >= floor) return t;
      }
      return 0;
    }

    if (rep.kind === 'yearly') {
      for (let i = 1; i <= 8; i++) {
        const yy = base.getFullYear() + i;
        if (rep.day > daysInMonth(yy, rep.mon - 1)) continue;   // 2/29 撞上平年 → 跳过
        const t = withSameTime(fromMs, yy, rep.mon - 1, rep.day);
        if (t >= floor) return t;
      }
      return 0;
    }
    return 0;
  }
  const ui = {
    tab: 'home',               // home | todo | settings
    todoGrabFront: true,       // 待办到点是否抢前台
    todoCatchUp: true          // 重开程序时是否补提醒过期待办
  };
  /* 提醒弹层当前弹的是哪一类：'item'（喝水/休息那种循环提醒）/'todo'/'memo'（备忘截止） */
  let alertKind = 'item';
  let alertMulti = null;          // 合并弹窗里的待办 id 列表（alertKind === 'todos' 时有效）
  let todoSeqQueue = [];          // 「逐条看」排下的队：按这个顺序一条条弹
  const MULTI_ID = '__multi';     // 合并弹窗占着提醒位时 rt.alertId 的值（不是真待办 id）
  let alertTodoId = null;
  let alertTodo = null;
  let alertMemoId = null;
  let alertMemo = null;

  /* --------------------------------------------------------------- 小工具 */
  const $ = (s, root) => (root || document).querySelector(s);
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

  function todayKey() {
    const d = new Date();
    const p = n => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
  }

  function fmt(sec) {
    sec = Math.max(0, Math.ceil(sec));
    const h = Math.floor(sec / 3600);
    const m = Math.floor((sec % 3600) / 60);
    const s = sec % 60;
    const p = n => String(n).padStart(2, '0');
    return h > 0 ? `${h}:${p(m)}:${p(s)}` : `${p(m)}:${p(s)}`;
  }

  /* --------------------------------------------------------------- 语音播报 */
  function speak(text) {
    if (!settings.speech || !('speechSynthesis' in window)) {
      /* 没开语音播报：直接报到，好让音乐按提示音那边的进度开始 */
      alertSoundDone();
      return;
    }
    try {
      window.speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text);
      u.lang = 'zh-CN';
      u.rate = 1.05;
      u.pitch = 1.15;
      u.onend = function () {
        alertSoundDone();
      };
      u.onerror = function () {
        alertSoundDone();
      };
      window.speechSynthesis.speak(u);
    } catch (e) {
      alertSoundDone();
    }
  }

  /* ------------------------------------------------ 提醒音乐
     流程：弹窗出现 → 到点的提示音 + 语音播报 → 两样都放完之后再等 3 秒 → 放一段音乐 →
     放完自动停（不循环）。关掉提醒（点完成/稍后）时会立刻停掉音乐、并取消还没开始的那次。 */
  const MUSIC_DELAY = 3000;
  const BUILTIN_MUSIC = 'assets/music.mp3';
  let musicTimer = null;
  let musicFellBack = false;      // 自选音乐读不出来、已经退回自带（用来给设置里那行小字加说明）
  /* 提示音、语音播报各自结束时报到一次，报到齐了才开始算那 3 秒 —— 谁先结束都行。
     waitWhat 是这一轮还差几件事没结束，waitSeq 记这份计数属于哪一轮提醒。 */
  let waitWhat = 0;
  let waitSeq = -1;
  /* 每次「停掉音乐」都把它 +1。播放在落地之前都要再核对一次这个号 ——
     这样「点了完成之后，迟到的播放/换歌重放把音乐又放出来」就不会发生了。 */
  let musicSeq = 0;

  /* 本地绝对路径 → file:// 地址（中文、空格、# 之类都要转义） */
  function musicFileUrl(p) {
    let s = String(p || '').replace(/\\/g, '/');
    if (/^[a-zA-Z]:/.test(s)) s = '/' + s;                  // D:/a.mp3 → /D:/a.mp3
    return 'file://' + s.split('/').map(function (seg, i) {
      return i <= 1 ? seg : encodeURIComponent(seg);        // 开头空段和 /D: 原样保留
    }).join('/');
  }

  /* 把当前设置里的音乐装到 <audio> 上，并把「当前：…」那行小字刷新一遍。
     自选文件读不出来时（被删了/挪走了）自动退回自带音乐。 */
  function applyMusicSrc() {
    const a = el.alertMusic;
    const p = settings.musicSrc;
    if (a) {
      const want = p ? musicFileUrl(p) : BUILTIN_MUSIC;
      if (a.getAttribute('src') !== want) {
        a.setAttribute('src', want);
        if (p) {
          /* 自选文件在启动时就发现读不出来（被删了/挪走了）→ 自动退回自带，并把设置清掉，
             免得每次提醒都白试一遍 */
          const onErr = function () {
            a.removeEventListener('error', onErr);
            if (settings.musicSrc !== p) return;      // 用户已经又换了/清了，别乱动
            musicFellBack = true;
            settings.musicSrc = '';
            saveSettings();
            applyMusicSrc();
          };
          a.addEventListener('error', onErr);
        }
        try { a.load(); } catch (e) { }
      }
    }
    if (el.musicPath) {
      el.musicPath.textContent = p
        ? ('当前：' + p)
        : (musicFellBack
          ? '当前：自带音乐（上次选的文件读不出来，已经自动换回来）'
          : '当前：自带音乐');
    }
  }

  /* 换一首：path 为空 = 用回自带音乐 */
  function setMusicSrc(path, silent) {
    settings.musicSrc = String(path || '');
    saveSettings();
    applyMusicSrc();
    const a = el.alertMusic;
    if (!a || !settings.musicSrc) {
      if (!silent) setCaption(settings.musicSrc ? '' : '已经换回自带音乐');
      return;
    }
    /* 试读一下，确认这个文件真的能放；失败就退回自带并直说 */
    let settled = false;
    const ok = function () {
      if (settled) return; settled = true; cleanup();
      if (!silent) setCaption('换好了，提醒时会放这首：' + baseName(settings.musicSrc));
    };
    const bad = function () {
      if (settled) return; settled = true; cleanup();
      setMusicSrc('', true);   // 退回自带（含清掉设置）
      setCaption('这个文件读不出来（可能格式不支持或被删了），已经用回自带音乐');
    };
    const cleanup = function () {
      a.removeEventListener('loadedmetadata', ok);
      a.removeEventListener('error', bad);
    };
    a.addEventListener('loadedmetadata', ok);
    a.addEventListener('error', bad);
    try { a.load(); } catch (e) { }
    setTimeout(function () { if (!settled) ok(); }, 2500);   // 有的格式不给元数据，别卡住用户
  }

  function baseName(p) {
    try { return String(p).replace(/\\/g, '/').split('/').pop() || String(p); }
    catch (e) { return String(p); }
  }

  /* ------------------------------------------------ 到点那一下的「提示音」
     默认是内置的 8-bit 小旋律（Sound.alert）。用户给某条提醒 / 待办指定了
     自己的音乐文件，这里就放那个文件；放不出来（被删了/格式不支持）就退回默认小旋律。
     「提醒音乐」要等这里放完（再算上语音播报）才开始，所以放完必须报一次 alertSoundDone()。 */
  const DEFAULT_TONE_MS = 1100;    // 内置小旋律响多久（Web Audio 排的音，没有 ended 事件，只能估）
  let toneTimer = null;

  /* 内置小旋律：排完音后按估的时长收尾 */
  function playDefaultTone() {
    try { Sound.alert(); } catch (e) { }
    if (toneTimer) clearTimeout(toneTimer);
    toneTimer = setTimeout(function () { toneTimer = null; alertSoundDone(); }, DEFAULT_TONE_MS);
  }

  function playAlertTone(path) {
    const a = el.alertTone;
    if (toneTimer) { clearTimeout(toneTimer); toneTimer = null; }
    if (!path || !a) { playDefaultTone(); return; }
    let done = false;
    const onEnded = function () { finish(false); };
    const onError = function () { finish(true); };
    const finish = function (useDefault) {
      if (done) return; done = true;
      try { a.removeEventListener('ended', onEnded); a.removeEventListener('error', onError); } catch (e) { }
      if (useDefault) playDefaultTone(); else alertSoundDone();
    };
    a.addEventListener('ended', onEnded);
    a.addEventListener('error', onError);
    try {
      a.src = musicFileUrl(path);
      a.currentTime = 0;
      const pr = a.play();
      if (pr && pr.catch) pr.catch(function () { finish(true); });
    } catch (e) { finish(true); }
  }
  function stopAlertTone() {
    const a = el.alertTone;
    if (toneTimer) { clearTimeout(toneTimer); toneTimer = null; }
    if (a) { try { a.pause(); a.currentTime = 0; } catch (e) { } }
  }

  function stopAlertMusic() {
    musicSeq++;                      // 作废所有还没落地的播放（定时器里的、play 回调里的）
    waitWhat = 0;                    // 也作废还没报到齐的那两个「等」
    if (musicTimer) { clearTimeout(musicTimer); musicTimer = null; }
    const a = el.alertMusic;
    if (a) { try { a.pause(); a.currentTime = 0; } catch (e) { } }
  }

  /* 提示音、语音播报各自结束时叫一次；两边都齐了才开始倒计时放音乐 */
  function alertSoundDone() {
    if (waitWhat <= 0) return;
    waitWhat--;
    if (waitWhat > 0) return;
    if (waitSeq !== musicSeq) return;                    // 这一轮已经作废了
    if (musicTimer) clearTimeout(musicTimer);
    musicTimer = setTimeout(function () {
      musicTimer = null;
      if (waitSeq !== musicSeq) return;                  // 期间被停过（点了完成/稍后）→ 不放
      if (!settings.music || !rt.alertId) return;        // 提醒没了 / 关了音乐
      const a = el.alertMusic;
      if (!a) return;
      try {
        a.currentTime = 0;
        const pr = a.play();
        if (pr && pr.catch) {
          pr.catch(function () {
            /* 自选文件放不出来（被删了/格式不支持）→ 退回自带音乐再放一次。
               但必须先确认提醒还开着、这一轮没被停过，否则就变成
               「点了休息了之后音乐自己响起来」了。 */
            if (waitSeq !== musicSeq) return;
            if (!settings.music || !rt.alertId) return;
            if (!settings.musicSrc) return;
            if (typeof diagLog === 'function') diagLog('music-custom-fail', { src: settings.musicSrc });
            settings.musicSrc = '';
            saveSettings();
            applyMusicSrc();
            if (waitSeq !== musicSeq) return;
            if (!settings.music || !rt.alertId) return;
            try { a.play(); } catch (e) { }
          });
        }
      } catch (e) { }
    }, MUSIC_DELAY);
  }

  /* 每次弹提醒都调一次：先作废上一轮，再挂上「提示音 + 播报都结束后放音乐」 */
  function armAlertMusic() {
    stopAlertMusic();
    if (!settings.music) return;
    waitWhat = 2;                    // 等两件事：到点的提示音、语音播报
    waitSeq = musicSeq;
  }

  /* =========================================================================
     Canvas：别感冒
     ========================================================================= */
  /* 配色照着参考图取 */
  /* =========================================================================
     DOM & 交互
     ========================================================================= */
  /* 透视网格：在屏幕下半部投影并缓存纵线，避免对 240vw 的 3D 遮罩表面逐帧合成。
     430px 透视、70 度倾角、64px 周期、2.6 秒速度及淡出沿用原 CSS。
     初始化失败会回退到原 CSS 网格。 */
  function CachedGrid(host) {
    this.host = host;
    this.canvas = document.createElement('canvas');
    this.ctx = this.canvas.getContext('2d');
    this.cache = document.createElement('canvas');
    this.cacheCtx = this.cache.getContext('2d');
    if (!this.ctx || !this.cacheCtx) throw new Error('Canvas unavailable');
    host.appendChild(this.canvas);
    this.elapsed = 0; this.lastAt = 0;
    this.width = 0; this.height = 0;
  }
  CachedGrid.prototype.resize = function () {
    const vw = innerWidth, vh = innerHeight;
    const layoutWidth = document.documentElement.clientWidth;
    const dpr = devicePixelRatio;
    const cached = document.body.classList.contains('grid-cached');
    if (vw === this.viewportWidth && vh === this.viewportHeight &&
      layoutWidth === this.layoutWidth && dpr === this.dpr && cached === this.cachedMode) return;
    this.viewportWidth = vw; this.viewportHeight = vh;
    this.layoutWidth = layoutWidth; this.dpr = dpr; this.cachedMode = cached;
    // 非整数 DPI 下 innerWidth/Height 会取整，CSS vw/vh 仍有小数；只在尺寸变化时读取。
    const css = getComputedStyle(this.host);
    const w = parseFloat(css.width) / (cached ? 1 : 2.4) || vw;
    const h = parseFloat(css.height) / (cached ? .5 : .62) || vh;
    this.width = w; this.height = h;
    // fixed 的 left:50% 使用扣除滚动条后的实际包含块宽度。
    this.centerX = document.documentElement.getBoundingClientRect().width / 2;
    // 柔和的背景最多 1600×800；前景文字、角色的 DPR 不受影响。
    const scale = Math.min(1, 1600 / w, 1600 / h);
    this.canvas.width = this.cache.width = Math.max(1, Math.round(w * scale));
    this.canvas.height = this.cache.height = Math.max(1, Math.round(h / 2 * scale));
    this.sx = this.canvas.width / w; this.sy = this.canvas.height / (h / 2);
    this.cacheCtx.setTransform(this.sx, 0, 0, this.sy, 0, 0);
    this.planeWidth = w * 2.4;
    this.planeHeight = h * .62;
    this.originY = h * .81;
    this.cos = Math.cos(70 * Math.PI / 180);
    this.sin = Math.sin(70 * Math.PI / 180);
    const q = h + 2 - this.originY;
    this.yEnd = Math.min(this.planeHeight / 2, q / (this.cos + q * this.sin / 430));
    const y0 = -this.planeHeight / 2;
    const a = this.point(0, y0), b = this.point(0, this.yEnd);
    const gradient = this.cacheCtx.createLinearGradient(0, a.y, 0, b.y);
    for (let i = 0; i <= 32; i++) {
      const y = y0 + (this.yEnd - y0) * i / 32;
      const stop = (this.point(0, y).y - a.y) / (b.y - a.y);
      gradient.addColorStop(Math.max(0, Math.min(1, stop)), 'rgba(111,181,107,' + this.alpha(y) * .2 + ')');
    }
    this.cacheCtx.fillStyle = gradient;
    for (let x = -this.planeWidth / 2; x < this.planeWidth / 2; x += 64) {
      this.quad(this.cacheCtx, x, y0, x + 1, this.yEnd);
    }
  };
  CachedGrid.prototype.point = function (x, y) {
    const k = 1 / (1 - y * this.sin / 430);
    return {x: this.centerX + x * k, y: this.originY + y * this.cos * k - this.height / 2};
  };
  CachedGrid.prototype.alpha = function (y) {
    return .95 * Math.max(0, Math.min(1, ((y / this.planeHeight + .5) - .12) / .88));
  };
  CachedGrid.prototype.quad = function (ctx, x0, y0, x1, y1) {
    const a=this.point(x0,y0),b=this.point(x1,y0),c=this.point(x1,y1),d=this.point(x0,y1);
    ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y);ctx.lineTo(c.x,c.y);ctx.lineTo(d.x,d.y);ctx.closePath();ctx.fill();
  };
  CachedGrid.prototype.frame = function (now) {
    this.resize();
    const ctx=this.ctx;
    ctx.setTransform(1,0,0,1,0,0);
    ctx.clearRect(0,0,this.canvas.width,this.canvas.height);
    ctx.drawImage(this.cache,0,0);
    ctx.setTransform(this.sx,0,0,this.sy,0,0);
    if (this.lastAt) this.elapsed += Math.max(0, now - this.lastAt);
    this.lastAt = now;
    const phase = (this.elapsed / 2600 % 1) * 64;
    for (let y=phase-this.planeHeight/2-64; y < this.yEnd; y+=64) {
      if (y < -this.planeHeight/2) continue;
      ctx.fillStyle='rgba(74,155,212,' + this.alpha(y) * .2 + ')';
      this.quad(ctx,-this.planeWidth/2,y,this.planeWidth/2,Math.min(y+1,this.yEnd));
    }
  };

  let cachedGrid = null;
  try {
    const host = document.querySelector('.grid-floor');
    if (host) {
      cachedGrid = new CachedGrid(host);
      cachedGrid.frame(performance.now());
      document.body.classList.add('grid-cached');
    }
  } catch (e) {
    if (cachedGrid) cachedGrid.canvas.remove();
    cachedGrid = null;
  }

  let decorAnimations = null;
  let decorLastAt = 0;
  function drawDecor(now) {
    const body = document.body;
    const allPaused = body.classList.contains('ablate-all-motion') || body.classList.contains('ablate-nothing');
    if (cachedGrid && !allPaused && !body.classList.contains('ablate-grid-motion')) {
      try { cachedGrid.frame(now); }
      catch (e) {
        cachedGrid.canvas.remove(); cachedGrid = null;
        body.classList.remove('grid-cached');
      }
    } else if (cachedGrid) { cachedGrid.lastAt = 0; }
    if (!decorAnimations || decorAnimations.some(function (entry) { return entry.animation.playState === 'idle'; })) {
      decorAnimations = [];
      document.querySelectorAll('.aurora,.dot,.logo').forEach(function (node) {
        node.getAnimations().forEach(function (animation) {
          animation.pause();
          decorAnimations.push({ animation: animation, aurora: node.classList.contains('aurora') });
        });
      });
    }
    const dt = decorLastAt ? Math.max(0, now - decorLastAt) : 0;
    decorLastAt = now;
    // 以原动画的 currentTime 推进，保留 CSS 缓动和方向；与角色共用 30fps。
    decorAnimations.forEach(function (entry) {
      if (entry.animation.playState === 'idle' || allPaused || (entry.aurora
        ? body.classList.contains('ablate-aurora-motion')
        : body.classList.contains('ablate-minor-motion'))) return;
      entry.animation.currentTime = (entry.animation.currentTime || 0) + dt;
    });
  }

  const stage = new Kunkun($('#stage'));
  const alertStage = new Kunkun($('#alertStage'), { fit: 300 });

  const el = {
    clock: $('#tbClock'),        // 顶栏时间（HH:MM:SS）
    date: $('#dateLine'),
    caption: $('#stageCaption'),
    overlay: $('#overlay'),
    alertTitle: $('#alertTitle'),
    alertDesc: $('#alertDesc'),
    alertDone: $('#alertDone'),
    alertAck: $('#alertAck'),
    alertSnooze: $('#alertSnooze'),
    overlayCard: $('#overlayCard'),
    alertMusic: $('#alertMusic'),
    alertTone: $('#alertTone'),
    alertMore: $('#alertMore'),
    lateBox: $('#lateBox'),
    lateChips: $('#lateChips'),
    lateInput: $('#lateInput'),
    lateFillOverlay: $('#lateFillOverlay'),
    lateFillDesc: $('#lateFillDesc'),
    lateFillChips: $('#lateFillChips'),
    lateFillInput: $('#lateFillInput'),
    lateFillSave: $('#lateFillSave'),
    lateFillSkip: $('#lateFillSkip'),
    lateFillClose: $('#lateFillClose'),
    alertOneByOne: $('#alertOneByOne'),
    alertClose: $('#alertClose'),
    floatWords: $('#floatWords'),
    btnToggle: $('#btnToggle'),
    btnResetAll: $('#btnResetAll'),
    btnTray: $('#btnTray'),
    btnAddItem: $('#btnAddItem'),
    panelList: $('#panelList'),
    alGz: $('#alGz'),
    alYi: $('#alYi'),
    alJi: $('#alJi'),
    tbMin: $('#tbMin'),
    tbTray: $('#tbTray'),
    tbClose: $('#tbClose'),
    petSizeRow: $('#petSizeRow'),
    petSizeSeg: $('#petSizeSeg'),
    skinRow: $('#skinRow'),
    skinSel: $('#skinSel'),
    btnSkinRefresh: $('#btnSkinRefresh'),
    chkSound: $('#chkSound'),
    chkMusic: $('#chkMusic'),
    btnTodoSound: $('#btnTodoSound'),
    musicPath: $('#musicPath'),
    btnPickMusic: $('#btnPickMusic'),
    btnResetMusic: $('#btnResetMusic'),
    chkSpeech: $('#chkSpeech'),
    chkNotify: $('#chkNotify'),
    scOverlay: $('#shichenOverlay'),
    scNow: $('#scNow'),
    scNowSub: $('#scNowSub'),
    scTip: $('#scTip'),
    scList: $('#scList'),
    scClose: $('#scClose'),
    itemOverlay: $('#itemOverlay'),
    itTitle: $('#itTitle'),
    itName: $('#itName'),
    itEmoji: $('#itEmoji'),
    itMinutes: $('#itMinutes'),
    itSave: $('#itSave'),
    itCancel: $('#itCancel'),
    itClose: $('#itClose'),
    /* 标签页 */
    tabbar: $('#tabbar'),
    tabHome: $('#tabHome'),
    tabTodo: $('#tabTodo'),
    tabSettings: $('#tabSettings'),
    todoBadge: $('#todoBadge'),
    /* 备忘 / 待办 */
    memoList: $('#memoList'),
    memoDoneBar: $('#memoDoneBar'),
    memoDoneBox: $('#memoDoneBox'),
    memoDoneList: $('#memoDoneList'),
    memoDoneOld: $('#memoDoneOld'),
    memoDoneMore: $('#memoDoneMore'),
    memoLateStat: $('#memoLateStat'),
    memoLateList: $('#memoLateList'),
    memoCatFilter: $('#memoCatFilter'),
    todoCatFilter: $('#todoCatFilter'),
    catManage: $('#catManage'),
    btnCatManage: $('#btnCatManage'),
    secCat: $('#secCat'),
    catNewName: $('#catNewName'),
    btnCatAdd: $('#btnCatAdd'),
    catMsg: $('#catMsg'),
    todoList: $('#todoList'),
    todoDoneBar: $('#todoDoneBar'),
    todoDoneBox: $('#todoDoneBox'),
    todoDoneList: $('#todoDoneList'),
    todoDoneOld: $('#todoDoneOld'),
    todoDoneMore: $('#todoDoneMore'),
    btnAddMemo: $('#btnAddMemo'),
    btnAddTodo: $('#btnAddTodo'),
    memoOverlay: $('#memoOverlay'),
    memoTitle: $('#memoTitle'),
    memoText: $('#memoText'),
    memoCat: $('#memoCat'),
    memoSave: $('#memoSave'),
    memoCancel: $('#memoCancel'),
    memoClose: $('#memoClose'),
    memoDueOn: $('#memoDueOn'),
    memoDueHint: $('#memoDueHint'),
    memoDueRow: $('#memoDueRow'),
    memoDueDate: $('#memoDueDate'),
    memoDueTime: $('#memoDueTime'),
    memoRemindRow: $('#memoRemindRow'),
    memoRemindBefore: $('#memoRemindBefore'),
    memoRemindEvery: $('#memoRemindEvery'),
    todoOverlay: $('#todoOverlay'),
    tdTitle: $('#tdTitle'),
    tdText: $('#tdText'),
    todoCat: $('#todoCat'),
    tdDate: $('#tdDate'),
    tdTime: $('#tdTime'),
    tdQuick: $('#tdQuick'),
    tdPrio: $('#tdPrio'),
    tdRepeat: $('#tdRepeat'),
    tdRepeatHint: $('#tdRepeatHint'),
    tdEveryRow: $('#tdEveryRow'),
    tdEveryDays: $('#tdEveryDays'),
    tdWeekRow: $('#tdWeekRow'),
    tdWeekDays: $('#tdWeekDays'),
    tdMonthRow: $('#tdMonthRow'),
    tdMonthMode: $('#tdMonthMode'),
    tdMonthDay: $('#tdMonthDay'),
    tdSave: $('#tdSave'),
    tdCancel: $('#tdCancel'),
    tdClose: $('#tdClose'),
    /* 设置 */
    chkDesktopPet: $('#chkDesktopPet'),
    desktopPetRow: $('#desktopPetRow'),
    chkPetTop: $('#chkPetTop'),
    petTopRow: $('#petTopRow'),
    petBubbleRow: $('#petBubbleRow'),
    petBubbleSel: $('#petBubbleSel'),
    chkDesktopCal: $('#chkDesktopCal'),
    calThemeSeg: $('#calThemeSeg'),
    calOpa: $('#calOpa'),
    calOpaOut: $('#calOpaOut'),
    chkCalSet: $('#chkCalSet'),
    chkEyeCare: $('#chkEyeCare'),
    eyeCareMsg: $('#eyeCareMsg'),
    chkEyeSet: $('#chkEyeSet'),
    eyeK: $('#eyeK'),
    eyeKOut: $('#eyeKOut'),
    eyeErr: $('#eyeErr'),
    chkEyeQuitRestore: $('#chkEyeQuitRestore'),
    pageTodo: $('#pageTodo'),
    pageDiary: $('#pageDiary'),
    diaryList: $('#diaryList'),
    btnDiaryExport: $('#btnDiaryExport'),
    btnDiaryBackfill: $('#btnDiaryBackfill'),
    diaryQuote: $('#diaryQuote'),
    dfMinus: $('#dfMinus'),
    dfPlus: $('#dfPlus'),
    dfVal: $('#dfVal'),
    diaryBackfillOverlay: $('#diaryBackfillOverlay'),
    dbDate: $('#dbDate'),
    dbOk: $('#dbOk'),
    dbCancel: $('#dbCancel'),
    dbClose: $('#dbClose'),
    diaryExportOverlay: $('#diaryExportOverlay'),
    deFrom: $('#deFrom'),
    deTo: $('#deTo'),
    deQuick: $('#deQuick'),
    deHint: $('#deHint'),
    deOk: $('#deOk'),
    deCancel: $('#deCancel'),
    deClose: $('#deClose'),
    tabDiary: $('#tabDiary'),
    chkAutoLaunch: $('#chkAutoLaunch'),
    chkAutoLaunchTodo: $('#chkAutoLaunchTodo'),
    chkTodoCatchUp: $('#chkTodoCatchUp'),
    btnOpenDataDir: $('#btnOpenDataDir'),
    btnOpenSkinsDir: $('#btnOpenSkinsDir'),
    skinsDirPath: $('#skinsDirPath'),
    setAbout: $('#setAbout'),
    /* 设置页左侧导航 */
    setNav: $('#setNav'),
    setCard: $('#setCard'),
    /* 软件更新 */
    updCur: $('#updCur'),
    updState: $('#updState'),
    updSrc: $('#updSrc'),
    updBar: $('#updBar'),
    updFill: $('#updFill'),
    updDesc: $('#updDesc'),
    updNote: $('#updNote'),
    updNoteRow: $('#updNoteRow'),
    btnUpdCheck: $('#btnUpdCheck'),
    btnUpdDownload: $('#btnUpdDownload'),
    btnUpdPage: $('#btnUpdPage'),
    btnUpdInstall: $('#btnUpdInstall'),
    chkUpdAuto: $('#chkUpdAuto'),
    updSrcBox: $('#updSrcBox'),
    updSrcDesc: $('#updSrcDesc'),
    /* 一键摸鱼 */
    chkMoyu: $('#chkMoyu'),
    moyuKey: $('#moyuKey'),
    chkTap: $('#chkTap'),
    tapKey: $('#tapKey'),
    tapHint: $('#tapHint'),
    moyuReset: $('#moyuReset'),
    moyuDesc: $('#moyuDesc'),
    moyuPick: $('#moyuPick'),
    moyuClear: $('#moyuClear'),
    moyuTarget: $('#moyuTarget')
  };

  /* 桌面版（Electron）才有：抢前台 / 托盘 / 宠物模式 / 电源事件 */

  /* 桌面版（Electron）才有：抢前台 / 托盘 / 宠物模式 / 电源事件。
     放在最前面声明：下面的皮肤初始化、屏幕缩放适配都要用它。 */
  const native = window.kunkunNative || null;
  if (native) document.body.classList.add('desktop');

  /* 统一版本号来源（v4.8.8）：以前顶栏徽标 / 关于小字硬编码 v4.7，
     发版不跟上就一直显示旧版本（朋友截图报的）。显示规则沿用更新页：
     x.y.z 只在结尾是 .0 时缩成 x.y。 */
  const APP_VER_DISP = (function () {
    try {
      const v = (native && native.appVersion) ? String(native.appVersion()) : '';
      return v ? 'v' + v.replace(/\.0$/, '') : '';
    } catch (e) { return ''; }
  })();
  (function () {
    const tv = document.getElementById('tbVer');
    if (tv && APP_VER_DISP) tv.textContent = APP_VER_DISP;
  })();

  /* ============================================================ 提醒事项模型 */
  function itemById(id) {
    for (let i = 0; i < settings.items.length; i++) {
      if (settings.items[i].id === id) return settings.items[i];
    }
    return null;
  }
  function itemIndex(id) {
    for (let i = 0; i < settings.items.length; i++) {
      if (settings.items[i].id === id) return i;
    }
    return -1;
  }
  function newId() {
    return 'it' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  }
  function normalizeItem(it) {
    const name = String(it.name || '提醒').slice(0, 12);
    return {
      id: String(it.id),
      name: name,
      emoji: it.emoji || '⏰',
      minutes: clamp(Math.round(+it.minutes) || 30, 1, 600),
      enabled: it.enabled !== false,
      color: it.color || PALETTE[0],
      goal: clamp(Math.round(+it.goal) || 8, 1, 99),
      title: it.title || ('该' + name + '啦！'),
      desc: it.desc || ('到点啦，' + name + '的时间到了。'),
      done: it.done || '我完成了',
      voice: it.voice || ('该' + name + '了'),
      /* 这条提醒自己的提示音（本地音乐文件路径）；空串 = 用内置默认小旋律 */
      sound: typeof it.sound === 'string' ? it.sound : ''
    };
  }
  function makeItem(name, emoji, minutes) {
    return normalizeItem({
      id: newId(),
      name: name,
      emoji: emoji,
      minutes: minutes,
      enabled: true,
      color: PALETTE[settings.items.length % PALETTE.length],
      goal: 8
    });
  }

  /* 把最新的提醒列表同步给主进程（托盘菜单 / 宠物右键菜单要用） */
  function pushState() {
    if (!native || !native.syncState) return;
    native.syncState({
      running: rt.running,
      petOn: !!settings.petOn,
      petTop: !!settings.petTop,
      calOn: !!settings.calOn,
      petSound: settings.sound,
      skin: settings.skin,
      items: settings.items.map(function (it) {
        return { id: it.id, name: it.name, emoji: it.emoji, minutes: it.minutes };
      })
    });
  }

  /* 主进程让「主界面出来」时用（托盘菜单点「待办 / 设置」） */
  function showWindowSelf() {
    if (native && native.showWindow) native.showWindow();
  }

  /* ---------------------------------------------------------- 宠物模式 */
  function updatePetSizeUI() {
    if (!el.petSizeSeg) return;
    const btns = el.petSizeSeg.querySelectorAll('button');
    for (let i = 0; i < btns.length; i++) {
      btns[i].classList.toggle('on', btns[i].dataset.size === settings.petSize);
    }
  }

  function choosePetSize(name) {
    if (PET_SIZE_KEYS.indexOf(name) < 0) return;
    settings.petSize = name;
    saveSettings();
    updatePetSizeUI();
    Sound.click();
    if (native && native.setPetSize) native.setPetSize(name);   // 主进程负责改宠物窗尺寸
    const txt = { max: '迷你 150×170', mid: '小小 118×134', min: '超小 92×104' }[name];
    setCaption('宠物大小已设为 <b>' + txt + '</b>');
  }

  /* 桌面宠物已经拆成独立窗口（pet.html + pet.js），主界面不再变形。
     这里只保留「切换宠物大小 / 形象」这些与主界面控件有关的事。 */

  /* ---------------------------------------------------------- 皮肤（主界面侧）
     绘制与皮肤状态在 pet-draw.js，取列表/载入在 skin-picker.js；
     这里只把两边接起来，并把「皮肤提示」写到舞台下方的说明文字里。 */
  function initSkin() {
    PETDRAW.setCaptionHandler(function (html) { setCaption(html); });
    PETDRAW.setSoundOn(settings.sound);
    SKINPICK.init(native, PETDRAW, {});
    if (!native || !native.skinsList || !el.skinRow) return;
    el.skinRow.hidden = false;
    /* 存着的皮肤已经不存在了 → 退回默认（顺手存一下，免得每次启动都白找） */
    const skinPickCurrent = function (list) {
      var ids = (list || []).map(function (s) { return s.id; });
      if (ids.indexOf(settings.skin) < 0) {
        settings.skin = '__default';
        saveSettings();
      }
      return settings.skin;
    };
    SKINPICK.fillSkinPicker(el.skinSel, skinPickCurrent);
    if (settings.skin && settings.skin !== '__default') SKINPICK.loadSkin(settings.skin);

    /* 「刷新」：重新扫一遍 skins 文件夹 —— 刚放进去的新形象不用重启软件就能选。
       顺手把当前形象的图重新读一遍，所以改了图（重画了 sheet.png）点一下也能立刻生效。 */
    if (el.btnSkinRefresh) {
      el.btnSkinRefresh.addEventListener('click', function () {
        if (el.btnSkinRefresh.classList.contains('busy')) return;   // 连点保护
        el.btnSkinRefresh.classList.add('busy');
        SKINPICK.fillSkinPicker(el.skinSel, skinPickCurrent).then(function (pickedNow) {
          settings.skin = pickedNow || '__default';
          saveSettings();
          if (native.skinChanged) native.skinChanged(settings.skin);   // 桌面宠物跟着换
          SKINPICK.loadSkin(settings.skin);                            // 重新读图
          const n = el.skinSel ? el.skinSel.options.length : 0;
          const cur = (el.skinSel && el.skinSel.selectedIndex >= 0)
            ? el.skinSel.options[el.skinSel.selectedIndex].textContent : '';
          setCaption('找到了 ' + n + ' 个形象' +
            (settings.skin === '__default' ? '（正在用手绘的篮球男孩）' : '，当前：' + cur));
          el.btnSkinRefresh.classList.remove('busy');
        }).catch(function () {
          el.btnSkinRefresh.classList.remove('busy');
          setCaption('刷新失败，等一会儿再点一次');
        });
      });
    }
  }

  /* ---------------------------------------------------------- 本地存储 */
  function loadStore() {
    try {
      const s = JSON.parse(localStorage.getItem(STORE_KEY.settings) || '{}');
      if (s && typeof s === 'object') {
        if (Array.isArray(s.items) && s.items.length) {
          settings.items = s.items
            .filter(function (it) { return it && it.id && it.name; })
            .map(normalizeItem);
        } else if (s.water || s.rest) {
          /* 老版本只有「喝水 / 休息」两条，平滑迁移过来 */
          const items = defaultItems();
          if (s.water) {
            items[0].minutes = clamp(Math.round(+s.water.minutes) || 45, 1, 600);
            items[0].enabled = s.water.enabled !== false;
          }
          if (s.rest) {
            items[1].minutes = clamp(Math.round(+s.rest.minutes) || 60, 1, 600);
            items[1].enabled = s.rest.enabled !== false;
          }
          settings.items = items;
        }
        if (typeof s.sound === 'boolean') settings.sound = s.sound;
        if (typeof s.music === 'boolean') settings.music = s.music;
        if (typeof s.musicSrc === 'string' && s.musicSrc.length < 500) settings.musicSrc = s.musicSrc;
        if (typeof s.todoSound === 'string' && s.todoSound.length < 500) settings.todoSound = s.todoSound;
        if (typeof s.speech === 'boolean') settings.speech = s.speech;
        if (s.petSize && PET_SIZE_KEYS.indexOf(s.petSize) >= 0) settings.petSize = s.petSize;
        if (typeof s.petOn === 'boolean') settings.petOn = s.petOn;
        if (typeof s.petTop === 'boolean') settings.petTop = s.petTop;
        if (+s.bubbleSec > 0) settings.bubbleSec = Math.max(1, Math.min(60, Math.round(+s.bubbleSec)));
        if (typeof s.calOn === 'boolean') settings.calOn = s.calOn;
        if (s.calTheme === 'dark' || s.calTheme === 'light') settings.calTheme = s.calTheme;
        if (isFinite(+s.calOpacity) && +s.calOpacity > 0) {
          settings.calOpacity = Math.min(100, Math.max(35, Math.round(+s.calOpacity)));
        }
        if (typeof s.skin === 'string' && s.skin) settings.skin = s.skin;
        if (isFinite(+s.diaryFont) && +s.diaryFont > 0) {
          settings.diaryFont = Math.min(24, Math.max(12, Math.round(+s.diaryFont)));
        }
        if (isFinite(+s.calScale) && +s.calScale > 0) {
          settings.calScale = Math.min(1.5, Math.max(0.8, +s.calScale));
        }
        settings.calLocked = !!s.calLocked;
      }
    } catch (e) { /* 忽略损坏数据 */ }
    if (!settings.items.length) settings.items = defaultItems();

    /* 事项颜色一律按调色板顺序派生（软件没有自定义颜色的功能）。
       这样换配色方案以后，老用户 localStorage 里的旧颜色也能立刻跟上，
       不需要版本号，也不会出现「版本号已是最新但颜色还是旧的」这种死角。 */
    settings.items.forEach(function (it, i) {
      it.color = PALETTE[i % PALETTE.length];
    });

    try {
      const st = JSON.parse(localStorage.getItem(STORE_KEY.stats) || '{}');
      if (st && st.date) {
        if (st.counts && typeof st.counts === 'object') {
          stats = { date: st.date, counts: st.counts };
        } else {
          /* 老版统计：{ water, rest } */
          stats = { date: st.date, counts: { water: +st.water || 0, rest: +st.rest || 0 } };
        }
      }
    } catch (e) { /* 忽略 */ }

    if (stats.date !== todayKey()) stats = { date: todayKey(), counts: {} };
  }

  function saveSettings() {
    try { localStorage.setItem(STORE_KEY.settings, JSON.stringify(settings)); } catch (e) { }
  }
  function saveStats() {
    try { localStorage.setItem(STORE_KEY.stats, JSON.stringify(stats)); } catch (e) { }
  }

  /* ---------------------------------------------------------- 计时逻辑 */
  function ensureTimer(it) {
    const total = it.minutes * 60;
    const t = rt.timers[it.id];
    if (!t) rt.timers[it.id] = { remaining: total, total: total };
    else if (t.total !== total) {
      t.total = total;
      t.remaining = Math.min(t.remaining, total);
    }
  }

  function resetTimer(id) {
    const it = itemById(id);
    if (!it) return;
    const total = it.minutes * 60;
    rt.timers[id] = { remaining: total, total: total };
  }

  function setItemMinutes(id, minutes) {
    const it = itemById(id);
    if (!it) return;
    it.minutes = clamp(Math.round(minutes) || 1, 1, 600);
    resetTimer(id);
    saveSettings();
  }

  function resetAll() {
    settings.items.forEach(function (it) { resetTimer(it.id); });
    render();
  }

  /* ---------------------------------------------------------- 到点提醒 */
  function fire(id, opts) {
    if (rt.alertId) return;                       // 已有提醒在进行
    const it = itemById(id);
    if (!it) return;
    rt.alertId = id;
    alertKind = 'item';
    alertTodoId = null;
    const info = opts || {};
    const title = info.title || it.title || ('该' + it.name + '啦！');

    el.alertTitle.textContent = title;
    el.alertTitle.dataset.text = title;
    el.alertDesc.textContent = info.desc || it.desc || '';
    el.alertDone.textContent = info.done || it.done || '我完成了';
    el.alertSnooze.textContent = '5 分钟后再说';
    if (el.alertAck) el.alertAck.hidden = true;
    el.overlay.style.setProperty('--accent', it.color || '#4A9BD4');
    el.overlay.hidden = false;

    alertStage.setMood('dance');
    alertStage.resize();
    spawnWords();
    stage.setMood('dance');
    setCaption('<b>' + (it.emoji || '') + ' ' + it.name + ' 时间到了！</b>');

    armAlertMusic();                 // 先挂好「提示音和播报都结束后放音乐」
    playAlertTone(it.sound);
    speak(info.voice || it.voice || ('该' + it.name + '了'));    notify(title, info.desc || it.desc || '');
    flashTitle(true);
    if (native) native.alert(id);
    try { el.alertDone.focus(); } catch (e) { }
  }

  /* 待办到点：复用同一套提醒弹层，只是内容来自待办那条 */
  function fireTodo(todo, late) {
    if (rt.alertId) return;
    if (!todo) return;
    rt.alertId = todo.id;
    alertKind = 'todo';
    alertTodoId = todo.id;
    alertTodo = todo;
    alertMulti = null;

    const title = late ? '这条待办已经过期啦' : '到点啦！';
    el.alertTitle.textContent = title;
    el.alertTitle.dataset.text = title;
    el.alertDesc.textContent = todo.text + '\n提醒时间：' + fmtTodoTime(todo.dueAt);
    el.alertDone.textContent = '完成 ✓';
    el.alertSnooze.textContent = '10 分钟后再说';
    if (el.alertOneByOne) el.alertOneByOne.hidden = true;
    if (el.alertAck) el.alertAck.hidden = true;
    el.overlay.style.setProperty('--accent', '#D9A15F');
    el.overlay.hidden = false;

    alertStage.setMood('dance');
    alertStage.resize();
    spawnWords();
    stage.setMood('dance');
    setCaption('<b>⏰ 待办到点：' + escapeHtml(todo.text) + '</b>');

    armAlertMusic();
    playAlertTone(settings.todoSound);
        speak(late ? '有一条待办已经过期了' : '待办时间到了');
    notify(title, todo.text);
    flashTitle(true);
    /* 用户可以在设置里关掉「抢前台」 —— 关掉就只弹窗 + 系统通知，不打断工作 */
    if (native && ui.todoGrabFront) native.alert(todo.id);
    try { el.alertDone.focus(); } catch (e) { }
    updateAlertMore();
  }

  /* 一条弹窗里合并显示好几条到点的待办：避免同一时刻设了 3 条就得连点 3 次。
     「全部完成」一把勾掉；「逐条看」则退出合并、交给下面按顺序一条条弹。 */
  function fireTodoMulti(list) {
    if (rt.alertId) return;
    if (!list || !list.length) return;
    rt.alertId = MULTI_ID;
    alertKind = 'todos';
    alertMulti = list.map(function (t) { return t.id; });
    alertTodoId = null;
    alertTodo = null;

    const title = '有 ' + list.length + ' 条待办到点了';
    el.alertTitle.textContent = title;
    el.alertTitle.dataset.text = title;
    const shown = list.slice(0, 4).map(function (t) { return '· ' + t.text; }).join('\n');
    el.alertDesc.textContent = shown +
      (list.length > 4 ? '\n…… 另外还有 ' + (list.length - 4) + ' 条' : '');
    el.alertDone.textContent = '全部完成 (' + list.length + ')';
    el.alertSnooze.textContent = '全部 10 分钟后再说';
    if (el.alertOneByOne) el.alertOneByOne.hidden = false;
    if (el.alertAck) el.alertAck.hidden = true;
    el.overlay.style.setProperty('--accent', '#D9A15F');
    el.overlay.hidden = false;
    if (el.alertMore) el.alertMore.hidden = true;      // 合并弹窗本身就是"全部"，不用再提示还有几条

    alertStage.setMood('dance');
    alertStage.resize();
    spawnWords();
    stage.setMood('dance');
    setCaption('<b>⏰ ' + list.length + ' 条待办到点了</b>');

    armAlertMusic();
    playAlertTone(settings.todoSound);
        speak('有 ' + list.length + ' 条待办到点了');
    notify(title, list.map(function (t) { return t.text; }).join('、'));
    flashTitle(true);
    if (native && ui.todoGrabFront) native.alert(null);
    try { el.alertDone.focus(); } catch (e) { }
  }

  /* 备忘到截止时间（或到了提前提醒的点）→ 全屏弹窗，和待办同一套 */
  /* ------------------------------- 备忘延期（过了截止时间还没完成）
     用户要的「统计延期事件 + 延期原因」：备忘一旦过了截止时间还没完成，
     下次弹提醒时顺手问一句原因（可留空），并累计延期次数与时长。
     数据就存在备忘自己身上（lateCount / lateMs / lateReason / lateLog），
     所以不用另开一张统计表，删掉备忘这些也跟着没了。 */
  const LATE_CHIPS = ['时间不够', '被打断', '等别人', '忘了', '事情变多'];
  let memoLateOpen = false;        // 延期统计明细展开着吗
  /* 已完成那栏的折叠状态：只在本次运行里记着，不跨重启（和分类筛选一样，开一次干净一次） */
  let memoDoneOpen = false, memoDoneMore = false;
  let todoDoneOpen = false, todoDoneMore = false;
  /* 展开已完成那栏时先摆几条出来，超出的收进「更早的 N 条」二级开关。
     别按「最近一周」分组 —— 老数据没有完成时间（doneAt=0），那样点开会一条都看不到；
     现在按「完成时间（没有就按记录时间）」从新到旧取前 DONE_SHOW 条，点开一定有东西看。 */
  const DONE_SHOW = 5;
  function doneSortKey(x) { return (+(x && x.doneAt) || 0) || (+(x && x.at) || 0); }
  let lateFillId = null;           // 正在补填延期原因的备忘 id
  let lateFillMode = 'complete';   // 'complete' = 点完成时顺便补原因；'reason' = 只想补一句原因
  let lateFillSaveAct = 'save';    // 主按钮的动作（save / complete，开窗时按来源定死）
  let lateFillSkipAct = 'skip';    // 次按钮的动作（skip / complete / close）
  /* 「刚过截止」的宽限：截止时间刚过的那一分钟不算逾期。
     提醒弹窗的标题（「备忘快到截止时间啦」/「这条待办已经过期啦」）用的就是这个 60 秒，
     这里必须同一个口径 —— 不然会出现「标题说快到截止时间、同一张窗里却问你逾期原因」，
     统计里还会冒出「逾期 1 次 · 拖了 0 分钟」这种既刺眼又没意义的记录。 */
  const LATE_GRACE_MS = 60000;
  /* 开机补记的上限：程序没开着的那段时间里错过、但已经过去太久的，不翻旧账
     （那种条目只能拿「现在 − 截止」估时长，搁置半年的会以「拖了 180 天」冲进统计第一名）。 */
  const LATE_BOOT_GRACE_MS = 12 * 60 * 60 * 1000;

  /* 完成一条备忘。逾期的那一笔交给 recordMemoLate 去记（同一回合不会重复记），
     why 有值就当作这次的原因；没写也照记，原因允许事后补。 */
  function completeMemo(m, why) {
    if (!m) return false;
    const now = Date.now();
    const reason = String(why || '').trim().slice(0, 60);
    if (!m.done) {
      if (m.dueAt && now > m.dueAt + LATE_GRACE_MS) recordMemoLate(m, reason);
      else if (reason) m.lateReason = reason;
    }
    m.done = true;
    m.doneAt = now;
    m.remindAt = 0;
    m.lateOpen = false;      // 这一回合结束：以后再逾期就是新的一回合，重新记一次
    saveTodoStore();
    renderMemos();
    return true;
  }

  /* 延期原因的两个口径必须分开，混在一起就会出现「没过期也被追着补原因」：
       · 完成前问一句 —— 这条现在正拖着（没完成 + 已经过了截止），或者之前记过延期；
       · 卡片上挂「补原因」按钮 —— 只认真的记过延期（hasLateRecord）。
     早先两条共用一句 "Date.now() > m.dueAt"，可截止时间一旦过去就永远成立，
     于是已完成的老备忘（比如「实验室聚餐」）也一直被挂着「补原因」，看着像在说过期。 */
  function lateReasonMissing(m) {
    if (!m) return false;
    if (m.lateReason) return false;
    if (Array.isArray(m.lateLog) && m.lateLog.some(function (x) { return x && x.text; })) return false;
    return true;
  }

  /* 完成前该不该问一句？（只管没完成的 —— 已经完成的谈不上"接下来会不会拖"）
     写过一次就不再问：补填是帮忙，不能变成骚扰。 */
  function needLateReasonOnDone(m) {
    if (!m || !m.dueAt || m.done) return false;
    if (!(hasLateRecord(m) || Date.now() > m.dueAt + LATE_GRACE_MS)) return false;
    return lateReasonMissing(m);
  }

  /* 完成得比截止晚吗？（doneAt 现在会跟着存盘，重启之后依然认得）
     老数据没有 doneAt，这条自然为假 —— 宁可漏报，也不能把按时完成的当延期去追。 */
  function wasLateAtCompletion(m) {
    return !!(m && m.done && m.dueAt && +m.doneAt > m.dueAt + LATE_GRACE_MS);
  }

  /* 卡片上要不要留「补原因」按钮？认两种：真的记过延期，或者确实完成得比截止晚。 */
  function needLateReason(m) {
    if (!m || !m.dueAt) return false;
    return (hasLateRecord(m) || wasLateAtCompletion(m)) && lateReasonMissing(m);
  }

  function lateFillChipPaint() {
    if (!el.lateFillChips || !el.lateFillInput) return;
    const cur = (el.lateFillInput.value || '').trim();
    const btns = el.lateFillChips.querySelectorAll('button');
    for (let i = 0; i < btns.length; i++) btns[i].classList.toggle('on', btns[i].textContent === cur);
  }

  /* 打开「补填延期原因」。
     mode:
       'complete' —— 用户点了这条备忘的「完成」、它又逾期了：保存 = 保存原因并完成；
       'reason'   —— 从卡片上的「补原因」进来（或这条已经完成了）：只写原因，不动完成状态。
     已完成的备忘一律按 'reason' 处理。 */
  function openLateFill(m, mode) {
    if (!m) return;
    lateFillId = m.id;
    lateFillMode = m.done ? 'reason' : (mode === 'reason' ? 'reason' : 'complete');
    const ms = (+m.lateMs || 0) || (m.dueAt ? Math.max(0, Date.now() - m.dueAt) : 0);
    if (el.lateFillDesc) {
      el.lateFillDesc.textContent = '「' + m.text + '」逾期了 ' + fmtDur(ms) +
        (m.done
          ? '，之前没写原因 —— 补一句？（不写也行）'
          : (lateFillMode === 'reason'
            ? '，之前没写原因 —— 补一句？（不写也行，这条还是未完成）'
            : '，之前没写原因 —— 补一句？（不写也行）'));
    }
    /* 两个按钮的文案和动作都在这里定死，免得后面按 mode 反复猜 */
    if (m.done) {
      if (el.lateFillSave) el.lateFillSave.textContent = '保存';
      if (el.lateFillSkip) el.lateFillSkip.textContent = '取消';
      lateFillSaveAct = 'save';
      lateFillSkipAct = 'close';
    } else if (lateFillMode === 'reason') {
      if (el.lateFillSave) el.lateFillSave.textContent = '只保存原因';
      if (el.lateFillSkip) el.lateFillSkip.textContent = '保存并完成';
      lateFillSaveAct = 'save';
      lateFillSkipAct = 'complete';
    } else {
      if (el.lateFillSave) el.lateFillSave.textContent = '保存并完成';
      if (el.lateFillSkip) el.lateFillSkip.textContent = '跳过，直接完成';
      lateFillSaveAct = 'save';
      lateFillSkipAct = 'skip';
    }
    if (el.lateFillChips) {
      if (!el.lateFillChips.dataset.ready) {
        el.lateFillChips.innerHTML = '';
        LATE_CHIPS.forEach(function (txt) {
          const b = document.createElement('button');
          b.type = 'button';
          b.textContent = txt;
          b.addEventListener('click', function () {
            if (el.lateFillInput.value.trim() === txt) el.lateFillInput.value = '';
            else el.lateFillInput.value = txt;
            lateFillChipPaint();
          });
          el.lateFillChips.appendChild(b);
        });
        el.lateFillChips.dataset.ready = '1';
      }
      if (el.lateFillInput) el.lateFillInput.value = m.lateReason || '';
      lateFillChipPaint();
    }
    if (el.lateFillOverlay) el.lateFillOverlay.hidden = false;
    setTimeout(function () { try { el.lateFillInput.focus(); } catch (e) { } }, 50);
  }

  /* 只写原因、不改变完成状态（卡片上「补原因」那条路用）。
     已经有逾期记录的话顺手把原因补到最近一条记录上，统计里就能看到。 */
  function saveLateReasonOnly(m, why) {
    const v = String(why || '').trim().slice(0, 60);
    if (!m || !v) return false;
    m.lateReason = v;
    if (Array.isArray(m.lateLog) && m.lateLog.length) {
      const last = m.lateLog[m.lateLog.length - 1];
      if (last && !last.text) last.text = v;
    }
    saveTodoStore();
    renderMemos();
    return true;
  }

  function closeLateFill() {
    if (el.lateFillOverlay) el.lateFillOverlay.hidden = true;
    lateFillId = null;
  }

  /* 出口（action）：
       'save'     —— 保存原因。正在完成这条 → 顺带完成；只是补原因（mode='reason'）
                      → 只写原因，完成状态一点不动。
       'skip'     —— 不写原因、直接完成（只在"点完成时补一句"那条路上出现）。
       'complete' —— 保存原因并完成（卡片上「补原因」弹窗的第二个按钮）。
       'close'    —— ✕ / 点遮罩 / Esc：只关窗，什么都不写、什么都不改。 */
  function finishLateFill(action) {
    const m = memoById(lateFillId);
    const mode = lateFillMode;
    const wasDone = !!(m && m.done);
    const why = String((el.lateFillInput && el.lateFillInput.value) || '');
    closeLateFill();
    if (!m) return;
    if (action === 'close') return;              // 关掉 ≠ 完成（以前这里会顺手把人勾掉）
    if (wasDone) {
      /* 事后补一句原因（不改完成状态），但原因和账必须一起落 —— 只写原因的话，
         这条备忘会既没有「延期 N 次」、又因为已有原因而不再提示补，整条在统计里消失。
         已经记过账的只补原因、不动时长（见 backfillMemoLate）。 */
      const v = String(why || '').trim().slice(0, 60);
      if (v || !hasLateRecord(m)) {
        const rec = backfillMemoLate(m, v);
        saveTodoStore();
        renderMemos();
        if (v) {
          setCaption('已补上逾期原因：<b>' + escapeHtml(v) + '</b>' +
            (rec ? '，并补记了 1 次逾期' : ''));
        } else {
          setCaption(rec ? '已补记 1 次逾期：<b>' + escapeHtml(m.text) + '</b>' : '');
        }
      }
      return;
    }
    if (action === 'skip') {
      completeMemo(m, '');
      setCaption('备忘已完成：<b>' + escapeHtml(m.text) + '</b>');
      return;
    }
    if (mode === 'reason' && action === 'save') {
      /* 只想补一句原因：不动完成状态 */
      const v = String(why || '').trim().slice(0, 60);
      if (!v) { setCaption('这次没写原因，什么都没改'); return; }
      saveLateReasonOnly(m, v);
      setCaption('已记下逾期原因：<b>' + escapeHtml(v) + '</b>（这条还是未完成）');
      return;
    }
    completeMemo(m, why);
    setCaption('备忘已完成：<b>' + escapeHtml(m.text) + '</b>');
  }

  function lateChipPaint() {
    if (!el.lateChips) return;
    const cur = (el.lateInput && el.lateInput.value || '').trim();
    const btns = el.lateChips.querySelectorAll('button');
    for (let i = 0; i < btns.length; i++) btns[i].classList.toggle('on', btns[i].textContent === cur);
  }

  /* 弹窗里「延期原因」那一块的显隐：只有确实过了截止时间（超过宽限）的备忘才问 */
  function paintLateBox(m) {
    if (!el.lateBox) return;
    const late = !!(m && !m.done && m.dueAt && Date.now() > m.dueAt + LATE_GRACE_MS);
    el.lateBox.hidden = !late;
    if (!late) return;
    if (el.lateChips && !el.lateChips.dataset.ready) {
      el.lateChips.innerHTML = '';
      LATE_CHIPS.forEach(function (txt) {
        const b = document.createElement('button');
        b.type = 'button';
        b.textContent = txt;
        b.addEventListener('click', function () {
          /* 再点一下同一个 = 取消，点错了不用手删 */
          if (el.lateInput.value.trim() === txt) el.lateInput.value = '';
          else el.lateInput.value = txt;
          lateChipPaint();
        });
        el.lateChips.appendChild(b);
      });
      el.lateChips.dataset.ready = '1';
    }
    if (el.lateInput) el.lateInput.value = m.lateReason || '';   // 上次写过就带出来，改一下即可
    lateChipPaint();
  }

  /* 弹窗那个「延期原因」输入框现在填的是什么 */
  function lateInputVal() {
    return String((el.lateInput && el.lateInput.value) || '').trim().slice(0, 60);
  }

  /* ============ 逾期 / 延期 两个计数器（口径是用户定的）============
     逾期 = 一个截止时间点被错过（到点了还没完成）。每个截止时间最多记一次，去重键是
            lateDue（记住「上次记的是哪个截止时间」）—— 所以「取消完成再勾一次」不会
            重复记，重启也不会。
     延期 = 你把截止时间往后挪了一次。改早、清空都不算；重复待办勾完自动排下一期也不算
            （那条路走的是 markTodoDone，不经过保存弹窗，天然不会被算进来）。
     两件事互相独立：错过旧期限之后再改期，就是「逾期 1 次 + 延期 1 次」。 */

  /* 这个截止时间点该不该记一笔逾期？（「刚过一分钟」不算，见 LATE_GRACE_MS） */
  function missPending(x) {
    if (!x || !x.dueAt) return false;
    if ((+x.lateDue || 0) === +x.dueAt) return false;                       // 这个期限已经记过了
    if (x.done) return (+x.doneAt || 0) > +x.dueAt + LATE_GRACE_MS;         // 完成得比截止晚 = 确实错过了
    return Date.now() > +x.dueAt + LATE_GRACE_MS;
  }

  /* 记一笔逾期。这个期限已经记过 → 只把「拖了多久」和原因刷到最新，不加次数。
     why 不传就从提醒弹窗那个输入框取；自动判定（tick / 读盘）一律传 ''，绝不替你编原因。 */
  function recordLate(x, why) {
    if (!x || !x.dueAt) return false;
    const now = Date.now();
    /* 「没真的过截止」就不算逾期，直接不记 —— 这是唯一的硬防线，下面所有调用点都靠它兜底。
       以前没有这一句：截止前的提前提醒弹出时点「我知道了 / 10 分钟后再说」也会记一笔，
       那时 lateMs 算出来是 0，于是没过期的备忘被标成「逾期 1 次」、还被要求补原因，
       而统计卡按 lateMs>0 过滤又把它排除掉，「卡片说逾期、统计里没有」就是这么来的。
       真逾期过一定有 lateMs > 0。 */
    const end = (+x.doneAt > +x.dueAt) ? +x.doneAt : now;
    if (end <= +x.dueAt + LATE_GRACE_MS) return false;
    if (why === undefined) why = lateInputVal();
    const reason = String(why || '').trim().slice(0, 60);
    const ms = end - +x.dueAt;
    if (!Array.isArray(x.lateLog)) x.lateLog = [];
    if (reason) x.lateReason = reason;
    if ((+x.lateDue || 0) === +x.dueAt) {
      /* 这个期限已经记过了：不加次数，只把时长/原因刷到最新 */
      x.lateMs = Math.max(+x.lateMs || 0, ms);
      const last = x.lateLog[x.lateLog.length - 1];
      if (last) { last.ms = x.lateMs; if (reason) last.text = reason; }
      return false;
    }
    x.lateDue = +x.dueAt;                     // 记住「这次记的是哪个截止时间」
    x.lateCount = (+x.lateCount || 0) + 1;
    x.lateMs = ms;
    x.lateOpen = true;
    x.lateLog.push({ at: Math.min(now, end), ms: ms, text: reason });
    if (x.lateLog.length > 20) x.lateLog = x.lateLog.slice(-20);
    return true;
  }

  /* 备忘那边沿用老名字（调用点很多，行为不变） */
  function recordMemoLate(m, why) { return recordLate(m, why); }

  /* 记一笔延期：只有「往后挪」才算（改早、清空、原来没期限都不算） */
  function recordExtend(x, from, to) {
    if (!x) return false;
    const a = +from || 0, b = +to || 0;
    if (!a || !b) return false;
    if (b <= a) return false;
    x.extCount = (+x.extCount || 0) + 1;
    if (!Array.isArray(x.extLog)) x.extLog = [];
    x.extLog.push({ at: Date.now(), from: a, to: b });
    if (x.extLog.length > 50) x.extLog = x.extLog.slice(-50);
    return true;
  }

  /* 弹窗里日期 + 时间选的这一刻（本地时区，和 dueAt 同一套算法）；算不出来返回 0 */
  function extCandTs(dateEl, timeEl) {
    const d = dateEl && dateEl.value;
    if (!d) return 0;
    const ts = new Date(d + 'T' + ((timeEl && timeEl.value) || '00:00')).getTime();
    return isNaN(ts) ? 0 : ts;
  }

  /* 「往后挪算不算一次延期」由用户定：弹窗里那个勾选框默认勾上。
     以前是「往后挪就自动记一笔」，但用户可能只是当初把时间填错了 —— 那种不该算延期。
     找不到控件时按老行为（记），保证调用点永远不会因为控件缺失而漏记。 */
  function extendWanted(chkId) {
    const c = document.getElementById(chkId);
    return !c || c.checked !== false;
  }

  /* 打开弹窗时把「记不记延期」那一行收起来、并把勾重新打上。
     不这么做的话，上一次编辑留下的提示会一直挂在弹窗里，得再改一次时间才消失（用户报的）。 */
  function resetExtendAsk(rowId, chkId) {
    const row = document.getElementById(rowId), chk = document.getElementById(chkId);
    if (row) row.hidden = true;
    if (chk) chk.checked = true;
  }

  /* 编辑时把时间往后挪 → 露出那个勾选框（默认勾上）；换一条、或没往后挪就收起来。
     idVar 取当前编辑的 id，srcOf 按 id 取条目，candOf 从日期/时间输入算新时间戳。 */
  function bindExtendAsk(rowId, chkId, idVar, srcOf, candOf) {
    const row = document.getElementById(rowId);
    const chk = document.getElementById(chkId);
    if (!row || !chk) return function () { };
    let lastId = null;
    return function () {
      const id = idVar();
      const src = id ? srcOf(id) : null;
      if (!src) { row.hidden = true; lastId = null; return; }        // 新增条目，不存在"延期"
      if (lastId !== id) { lastId = id; row.hidden = true; chk.checked = true; }   // 换了一条 → 复位
      const cand = candOf(), cur = +src.dueAt || 0;
      if (cand && cur && cand > cur) {
        if (row.hidden) { row.hidden = false; chk.checked = true; }
      } else {
        row.hidden = true;
        chk.checked = true;
      }
    };
  }

  /* 弹窗里的日期/时间输入是静态 DOM，所以在 document 上挂一次即可（不用去改两个 open 函数） */
  const refreshMemoExt = bindExtendAsk('memoExtRow', 'memoExtChk',
    function () { return editingMemoId; },
    function (id) { return memoById(id); },
    function () { return extCandTs(document.getElementById('memoDueDate'), document.getElementById('memoDueTime')); });
  const refreshTodoExt = bindExtendAsk('todoExtRow', 'todoExtChk',
    function () { return editingTodoId; },
    function (id) { return todoById(id); },
    function () { return extCandTs(document.getElementById('tdDate'), document.getElementById('tdTime')); });
  document.addEventListener('input', function (e) {
    const id = e.target && e.target.id;
    if (id === 'memoDueDate' || id === 'memoDueTime') refreshMemoExt();
    else if (id === 'tdDate' || id === 'tdTime') refreshTodoExt();
  }, true);
  document.addEventListener('change', function (e) {
    const id = e.target && e.target.id;
    if (id === 'memoDueDate' || id === 'memoDueTime') refreshMemoExt();
    else if (id === 'tdDate' || id === 'tdTime') refreshTodoExt();
  }, true);

  /* 扫一遍：到点了还没完成的（或者完成得比截止晚的）自己记一笔逾期 —— 不用等用户点弹窗。
     用户定的口径是「没完成、也没改截止时间，就算逾期」，这是截止时间的性质，
     不该取决于他点没点那个按钮（弹窗被晾着、被 12 小时宽限静默清掉，都不该漏记）。 */
  function sweepLate(list) {
    let changed = false;
    (list || []).forEach(function (x) {
      if (!missPending(x)) return;
      if (recordLate(x, '')) changed = true;
    });
    return changed;
  }

  /* 开机那一遍（和 tick 那遍的区别）：程序没开着的那段时间里错过的截止时间也算数，
     但「早就过期、一直没人管」的旧条目不翻旧账 —— 那种条目只能拿「现在 − 截止」估时长，
     搁置半年的备忘会以「拖了 180 天」冲进统计第一名，用户看着莫名其妙。
     做法：超过 LATE_BOOT_GRACE_MS 的老账只盖一个「这个期限已经处理过」的戳（lateDue），
     不计次数、不计时长，之后 tick 也不会再把它算进来。 */
  function sweepLateOnBoot(list) {
    let changed = false;
    (list || []).forEach(function (x) {
      if (!x || !x.dueAt) return;
      if ((+x.lateDue || 0) === +x.dueAt) return;
      if (missPending(x)) { if (recordLate(x, '')) changed = true; return; }
      if (x.done) return;
      if (Date.now() - +x.dueAt > LATE_BOOT_GRACE_MS) { x.lateDue = +x.dueAt; changed = true; }
    });
    return changed;
  }

  /* 事后给一条【已验证完成】的备忘补逾期原因。和 recordLate 的区别：
     写原因必须同时把账记上，而且已经记过账的不许再改时长。 */
  function backfillMemoLate(m, why) {
    if (!m || !m.dueAt) return false;
    const v = String(why || '').trim().slice(0, 60);
    if (hasLateRecord(m)) {
      /* 那次逾期的「拖了多久」在完成那一刻就定死了，事后点一次不该算成「拖到现在」 */
      if (v) m.lateReason = v;
      return false;
    }
    const now = Date.now();
    if (now <= m.dueAt) {
      /* 根本没拖过（完成得比截止早）：只留原因，不记账 */
      if (v) m.lateReason = v;
      return false;
    }
    /* 光写原因不记账 = 这条备忘在逾期统计里隐身（用户真实遇到的「KBS英文论文润色」：
       lateReason 写着「中秋节休假」，lateCount 却是 0，既没有「逾期 N 次」也进不了统计）。
       时长优先用真实完成时间（doneAt 现在会存盘），没有再退到「截止到现在」。 */
    const end = (+m.doneAt > m.dueAt) ? +m.doneAt : now;
    if (!Array.isArray(m.lateLog)) m.lateLog = [];
    m.lateDue = +m.dueAt;                       // 记上「这次记的是这个截止时间」
    m.lateOpen = true;
    m.lateCount = (+m.lateCount || 0) + 1;
    m.lateMs = Math.max(1, end - m.dueAt);
    m.lateLog.push({ at: now, ms: m.lateMs, text: v });
    if (m.lateLog.length > 20) m.lateLog = m.lateLog.slice(-20);
    if (v) m.lateReason = v;
    return true;
  }

  /* 真的延期过吗：记过延期 **并且** 确实拖了时间（lateMs > 0）。
     必须是两个条件 —— 老版本会把「没过期」的也记成延期（lateCount 加了但 lateMs = 0），
     光看 lateCount 的话，卡片上就会冒出「延期 N 次」和补原因提示。
     卡片小标、补原因提示、延期统计卡统一走这一个判断，免得三处口径不一致。 */
  function hasLateRecord(m) {
    return !!m && (+m.lateCount || 0) > 0 && (+m.lateMs || 0) > 0;
  }

  /* 卡片上的两个小标：逾期（错过过截止时间）和延期（把截止时间往后挪过）——
     互相独立，各显示各的：错过旧期限之后又改期，就是「逾期 1 次 · 延期 1 次」。 */
  function appendLateTags(meta, x) {
    if (!meta || !x) return;
    if (hasLateRecord(x)) {
      const tag = document.createElement('span');
      tag.className = 'late-tag';
      tag.textContent = '逾期 ' + (+x.lateCount || 0) + ' 次';
      tag.title = '错过截止 ' + (+x.lateCount || 0) + ' 次，累计拖了 ' + fmtDur(x.lateMs || 0) +
        (x.lateReason ? '；原因：' + x.lateReason : '');
      meta.appendChild(tag);
    }
    const ext = +x.extCount || 0;
    if (ext > 0) {
      const last = (Array.isArray(x.extLog) && x.extLog.length) ? x.extLog[x.extLog.length - 1] : null;
      const tag = document.createElement('span');
      tag.className = 'ext-tag';
      tag.textContent = '延期 ' + ext + ' 次';
      tag.title = '把截止时间往后挪过 ' + ext + ' 次' +
        (last ? '；最近一次挪到了 ' + fmtTodoTime(last.to) : '');
      meta.appendChild(tag);
    }
  }

  /* 已完成那栏的拼装：未完成留在上面的列表里，已完成的收进这条折叠栏。
     默认是收着的（列表里就只剩未完成），点开先摆最近完成的 DONE_SHOW 条，剩下的再由
     「更早的 N 条」放出来。收着的时候行也照样渲染在 DOM 里（整块 hidden）。 */
  function paintDoneBox(kind, doneRows, total) {
    const bar = kind === 'memo' ? el.memoDoneBar : el.todoDoneBar;
    const box = kind === 'memo' ? el.memoDoneBox : el.todoDoneBox;
    const listEl = kind === 'memo' ? el.memoDoneList : el.todoDoneList;
    const oldEl = kind === 'memo' ? el.memoDoneOld : el.todoDoneOld;
    const moreEl = kind === 'memo' ? el.memoDoneMore : el.todoDoneMore;
    if (!bar || !box) return;
    if (!total) { bar.hidden = true; box.hidden = true; return; }
    const open = kind === 'memo' ? memoDoneOpen : todoDoneOpen;
    const more = kind === 'memo' ? memoDoneMore : todoDoneMore;
    /* 完成得晚的排前面（没有完成时间的按记录时间），前 DONE_SHOW 条直接摆出来 */
    const sorted = doneRows.slice().sort(function (a, b) { return b[0] - a[0]; });
    const head = sorted.slice(0, DONE_SHOW);
    const tail = sorted.slice(DONE_SHOW);
    const titleEl = bar.querySelector('.done-title');
    if (titleEl) titleEl.textContent = '🗂 已完成 ' + total + ' 条';
    const caretEl = bar.querySelector('.done-caret');
    if (caretEl) caretEl.textContent = open ? '收起 ▲' : '展开 ▼';
    bar.hidden = false;
    box.hidden = !open;
    const fill = function (host, rows, show) {
      if (!host) return;
      host.innerHTML = '';
      rows.forEach(function (r) { host.appendChild(r[1]); });
      host.hidden = !show;
    };
    fill(listEl, head, true);
    fill(oldEl, tail, more);
    if (moreEl) {
      moreEl.hidden = tail.length === 0;
      moreEl.textContent = more ? '收起更早的 ▴' : '更早的 ' + tail.length + ' 条 ▾';
    }
  }

  /* 延期统计：只算真的延期过的备忘 */
  function lateStatRows() {
    return memos
      .filter(hasLateRecord)
      .map(function (m) { return { m: m, ms: +m.lateMs || 0, why: m.lateReason || '' }; })
      .sort(function (a, b) { return b.ms - a.ms; });
  }

  function renderMemoLateStat() {
    if (!el.memoLateStat) return;
    const rows = lateStatRows();
    if (!rows.length) {
      el.memoLateStat.hidden = true;
      if (el.memoLateList) el.memoLateList.hidden = true;
      return;
    }
    const total = rows.reduce(function (s, r) { return s + r.ms; }, 0);
    const times = rows.reduce(function (s, r) { return s + (+r.m.lateCount || 0); }, 0);
    /* 延期（把截止往后挪过几次）也算个总数摆在这儿 —— 和逾期是两回事，分开列 */
    const exts = memos.reduce(function (s, m) { return s + (+m.extCount || 0); }, 0);
    const byWhy = {};
    rows.forEach(function (r) {
      const k = r.why || '没写原因';
      byWhy[k] = (byWhy[k] || 0) + 1;
    });
    const top = Object.keys(byWhy)
      .sort(function (a, b) { return byWhy[b] - byWhy[a]; })
      .map(function (k) { return k + ' ×' + byWhy[k]; })
      .slice(0, 3).join('、');
    el.memoLateStat.hidden = false;
    el.memoLateStat.innerHTML =
      '<span class="ls-toggle">' + (memoLateOpen ? '收起 ▲' : '展开 ▼') + '</span>' +
      '📊 逾期备忘 <b>' + rows.length + '</b> 条 · 累计 <b>' + fmtDur(total) + '</b>' +
      ' · 平均 <b>' + fmtDur(Math.round(total / rows.length)) + '</b>' +
      (times > rows.length ? ' · 逾期共 <b>' + times + '</b> 次' : '') +
      (exts ? ' · 延期 <b>' + exts + '</b> 次' : '') +
      '<br>原因：' + escapeHtml(top);
    if (el.memoLateList) {
      el.memoLateList.hidden = !memoLateOpen;
      if (memoLateOpen) {
        el.memoLateList.innerHTML = rows.map(function (r) {
          const why = r.why || '没写原因';
          return '<div class="late-row">' +
            '<span class="lr-text">' + escapeHtml(r.m.text) + '</span>' +
            '<span class="lr-ms">拖了 ' + fmtDur(r.ms) + '</span>' +
            '<span class="lr-why" title="' + escapeHtml(why) + '">' + escapeHtml(why) + '</span>' +
            '</div>';
        }).join('');
      }
    }
  }

  function fireMemoAlert(m, late) {
    if (rt.alertId) return;
    if (!m) return;
    rt.alertId = m.id;
    alertKind = 'memo';
    alertMemoId = m.id;
    alertMemo = m;
    alertMulti = null;

    const title = late ? '这条备忘已经到截止时间啦' : '备忘快到截止时间啦';
    el.alertTitle.textContent = title;
    el.alertTitle.dataset.text = title;
    el.alertDesc.textContent = m.text + '\n截止时间：' + fmtTodoTime(m.dueAt) +
      (late ? '（已过期）' : '（' + fmtFromNow(m.dueAt) + '）');
    el.alertDone.textContent = '完成 ✓';
    el.alertSnooze.textContent = '10 分钟后再说';
    if (el.alertOneByOne) el.alertOneByOne.hidden = true;
    if (el.alertAck) el.alertAck.hidden = false;
    paintLateBox(m);                 // 已过截止的备忘：多问一句延期原因
    el.overlay.style.setProperty('--accent', '#D9A15F');
    el.overlay.hidden = false;

    alertStage.setMood('dance');
    alertStage.resize();
    spawnWords();
    stage.setMood('dance');
    setCaption('<b>⏰ 备忘提醒：' + escapeHtml(m.text) + '</b>');

    armAlertMusic();
    playAlertTone(settings.todoSound);
        speak(late ? '有一条备忘到截止时间了' : '有一条备忘快到截止时间了');
    notify(title, m.text);
    flashTitle(true);
    if (native && ui.todoGrabFront) native.alert(m.id);
    try { el.alertDone.focus(); } catch (e) { }
    updateAlertMore();
  }

  /* 弹窗正显示时，告诉用户后面还排着几条待办（每 250ms 的 tick 会刷新它） */
  function updateAlertMore() {
    if (!el.alertMore) return;
    if (!rt.alertId || alertKind === 'todos' || alertKind === 'memo') { el.alertMore.hidden = true; return; }
    const n = pendingTodoAlerts().filter(function (t) { return t.id !== rt.alertId; }).length;
    if (n > 0) {
      el.alertMore.textContent = '还有 ' + n + ' 条待办也到点了 —— 处理完这条会接着弹';
      el.alertMore.hidden = false;
    } else {
      el.alertMore.hidden = true;
    }
  }

  /* 现在到点、且还没超过宽限期（12 小时）的待办；超期的顺手清掉提醒位 */
  function pendingTodoAlerts() {
    const now = Date.now();
    let changed = false;
    const out = [];
    sortedTodos().forEach(function (t) {
      if (t.done || !t.remindAt || t.remindAt > now) return;
      const lateTooLong = t.dueAt && (t.dueAt < now - LATE_GRACE_MS) && (now - t.dueAt) > TODO_LATE_GRACE;
      if (lateTooLong) { t.remindAt = 0; changed = true; return; }
      out.push(t);
    });
    if (changed) { saveTodoStore(); renderTodos(); }
    return out;
  }

  function closeAlert() {
    rt.alertId = null;
    alertKind = 'item';
    alertTodoId = null;
    alertTodo = null;
    alertMemoId = null;
    alertMemo = null;
    alertMulti = null;
    waitWhat = 0;                    // 关掉提醒就不再排队放音乐
    stopAlertMusic();
    /* 点了「我休息了 / 我喝了」之后，不该还有任何声音在响：
       · 语音播报可能还没说完 → 直接掐掉
       · 提醒那串 8-bit 小旋律是用 Web Audio 排的（alert() 一次排好几个音），
         它没法单独停 → 把整个音频上下文挂起（下次发声时会自动 resume） */
    try { if (window.speechSynthesis) window.speechSynthesis.cancel(); } catch (e) { }
    try { Sound.silence(); } catch (e) { }
    stopAlertTone();                 // 到点那一下的提示音也一起停
    el.overlay.hidden = true;
    el.floatWords.innerHTML = '';
    if (el.alertMore) el.alertMore.hidden = true;
    if (el.alertOneByOne) el.alertOneByOne.hidden = true;
    if (el.alertAck) el.alertAck.hidden = true;
    if (el.lateBox) el.lateBox.hidden = true;
    flashTitle(false);
    if (native) native.dismiss();
    setMood('cheer', 2200);
  }

  function completeAlert() {
    const id = rt.alertId;
    if (!id) return;
    /* 合并弹窗的「全部完成」：列表里那几条一起勾掉（重复待办照样各自排下一期） */
    if (alertKind === 'todos') {
      const ids = alertMulti ? alertMulti.slice() : [];
      ids.forEach(function (x) { markTodoDone(x); });
      todoSeqQueue = [];
      closeAlert();
      setCaption('已把 ' + ids.length + ' 条待办标为完成');
      return;
    }
    /* 待办：勾掉完成，不动「每日次数」统计（那是喝水/休息的目标计数）。
       重复待办走 markTodoDone（会直接排下一期），不要在别处再改一遍数据。 */
    if (alertKind === 'todo') {
      markTodoDone(id);
      todoSeqQueue = todoSeqQueue.filter(function (x) { return x !== id; });
      closeAlert();
      return;
    }
    /* 备忘：勾掉完成，提醒位清掉 */
    if (alertKind === 'memo') {
      const mm = memoById(id);
      /* 弹窗里如果显示了「延期原因」那一块，就把填的内容一起带上 */
      const why = (el.lateBox && !el.lateBox.hidden && el.lateInput) ? el.lateInput.value : '';
      closeAlert();
      if (mm) {
        completeMemo(mm, why);
        setCaption('备忘已完成：<b>' + escapeHtml(mm.text) + '</b>');
      }
      return;
    }
    if (stats.date !== todayKey()) stats = { date: todayKey(), counts: {} };
    stats.counts[id] = (stats.counts[id] || 0) + 1;
    saveStats();
    resetTimer(id);
    Sound.confirm();
    closeAlert();
    render();
  }

  function snoozeAlert() {
    const id = rt.alertId;
    if (!id) return;
    /* 合并弹窗的「全部 10 分钟后再说」：这一批一起延后 */
    if (alertKind === 'todos') {
      const ids = alertMulti ? alertMulti.slice() : [];
      const until = Date.now() + 10 * 60 * 1000;
      ids.forEach(function (x) {
        const td = todoById(x);
        if (td) td.remindAt = until;
      });
      saveTodoStore();
      renderTodos();
      todoSeqQueue = [];
      closeAlert();
      setCaption(ids.length + ' 条待办已延后 10 分钟');
      return;
    }
    /* 待办：把下次提醒时间往后推 10 分钟 */
    if (alertKind === 'todo') {
      const td = todoById(id);
      if (td) {
        td.remindAt = Date.now() + 10 * 60 * 1000;
        saveTodoStore();
        renderTodos();
        setCaption('待办 <b>' + escapeHtml(td.text) + '</b> 已延后 10 分钟');
      }
      todoSeqQueue = todoSeqQueue.filter(function (x) { return x !== id; });
      closeAlert();
      return;
    }
    /* 备忘：往后推 10 分钟（期间到截止也不怕，反正下次还弹） */
    if (alertKind === 'memo') {
      const mm = memoById(id);
      if (mm) {
        /* 只有真的过了截止才算延期（提前提醒时点「10 分钟后再说」不算），
           判断交给 recordMemoLate 兜底，这里不再自己算一遍 */
        recordMemoLate(mm);
        mm.remindAt = Date.now() + 10 * 60 * 1000;
        saveTodoStore();
        renderMemos();
        setCaption('备忘 <b>' + escapeHtml(mm.text) + '</b> 已延后 10 分钟');
      }
      closeAlert();
      return;
    }
    const t = rt.timers[id] || { total: SNOOZE_SEC };
    rt.timers[id] = { remaining: SNOOZE_SEC, total: Math.max(t.total, SNOOZE_SEC) };
    const it = itemById(id);
    closeAlert();
    if (it) setCaption('<b>' + it.name + '</b>提醒已延后 5 分钟');
    render();
  }

  /* 「我知道了」：备忘提醒专用 —— 不标完成、也不打断周期。
     弹窗弹出时 checkMemoDue 已经调过 advanceMemoRemind，remindAt 已排到下一个
     周期点（一次性提醒则置 0 = 不再提醒），所以这里只关弹窗、不动数据。 */
  function ackAlert() {
    const id = rt.alertId;
    if (!id) return;
    if (alertKind === 'memo') {
      const mm = memoById(id);
      /* 已经过了截止还点「我知道了」= 这次确实延期了，记一笔再关 */
      if (mm && !mm.done && mm.dueAt && Date.now() > mm.dueAt) {
        recordMemoLate(mm);
        saveTodoStore();
        renderMemos();
      }
      closeAlert();
      if (mm) {
        if (mm.remindAt && mm.remindAt > 0) {
          setCaption('好的，备忘 <b>' + escapeHtml(mm.text) + '</b> 知道了，按设定周期继续提醒');
        } else {
          setCaption('好的，备忘 <b>' + escapeHtml(mm.text) + '</b> 知道了，不再提醒');
        }
      }
      return;
    }
    closeAlert();   // 非备忘误触：只关弹窗，不改变任何数据
  }

  function setMood(m, ms) {
    stage.setMood(m);
    if (moodTimer) clearTimeout(moodTimer);
    if (ms) moodTimer = setTimeout(function () { if (!rt.alertId) stage.setMood('idle'); }, ms);
  }

  function setCaption(html) { if (el.caption.innerHTML !== html) el.caption.innerHTML = html; }

  /* ------------------------------------------- 睡眠 / 息屏自动暂停 */
  /* gapPause：不是电源事件、而是靠「两次 tick 间隔异常大」推测出来的暂停，
     时间恢复流动后自动解除；电源事件触发的暂停只能由 resume / unlock 解除。 */
  let gapPause = false;

  /* 睡眠/息屏 ≥ 5 分钟 = 算休息过了：唤醒后把「休息」计时重置为完整间隔，
     重新开始下一次计时（人确实歇过了，不该接着上次没数完的继续）。 */
  const REST_RESET_AFTER_MS = 5 * 60 * 1000;
  let sleepAt = 0;        // 进入睡眠的时刻（电源事件路径）
  let sleepGapMs = 0;     // tick 推断路径已知的睡眠时长（毫秒）
  let lastWakeReset = false;   // 最近一次唤醒是否重置了「休息」（自检钩子读它）

  function setSleepPause(on, gapMs) {
    if (rt.sleeping === on) {
      /* 已处于目标状态：tick 推断路径可能补一个已知时长，收下更大的那个 */
      if (on && gapMs > sleepGapMs) sleepGapMs = gapMs;
      return;
    }
    rt.sleeping = on;
    last = Date.now();                 // 不管暂停还是恢复，都把基准时间拉到现在
    if (on) {
      sleepAt = Date.now();
      if (gapMs) sleepGapMs = gapMs;
      setCaption('<b>电脑睡眠 / 息屏中</b> · 计时已自动暂停');
      stage.setMood('idle');
    } else {
      /* 醒来：算这次睡了多久（电源路径用起止时刻，tick 推断路径用已知间隔，取大者兜底） */
      const elapsed = Date.now() - (sleepAt || Date.now());
      const slept = Math.max(elapsed, sleepGapMs);
      sleepAt = 0;
      sleepGapMs = 0;
      lastWakeReset = slept >= REST_RESET_AFTER_MS && restResetIfNeeded();
      if (lastWakeReset) {
        setCaption('电脑已唤醒 · 休息超过 ' + (REST_RESET_AFTER_MS / 60000) +
          ' 分钟算休息过，「休息」计时已重新开始');
      } else {
        setCaption('电脑已唤醒 · 计时继续');
      }
    }
    render();
  }

  /* 睡眠/息屏超阈值 = 算休息过了：把「休息」项重置为完整间隔。
     计时器被用户手动暂停时不自动重置（尊重手动暂停）。返回 true 表示重置了。 */
  function restResetIfNeeded() {
    if (!rt.running) return false;
    let hit = false;
    settings.items.forEach(function (it) {
      if (it.id === 'rest' && it.enabled) { resetTimer(it.id); hit = true; }
    });
    return hit;
  }

  /* 自检专用钩子（只有 --diag-* 跑的时候被主进程调，正常使用不会碰它）：
     模拟一次「睡眠-唤醒」，sleptMs 指定睡了多久（毫秒），返回休息/喝水当前剩余秒数。 */
  window.__simSleepResume = function (sleptMs) {
    setSleepPause(true);
    sleepAt = Date.now() - (sleptMs || 0);
    lastWakeReset = false;
    setSleepPause(false);
    const t = rt.timers['rest'];
    const w = rt.timers['water'];
    return { rest: t ? t.remaining : -1, water: w ? w.remaining : -1, reset: lastWakeReset };
  };

  /* ---------------------------------------------------------- 系统通知 */
  function notify(title, body) {
    if (!el.chkNotify.checked) return;
    if (!('Notification' in window) || Notification.permission !== 'granted') return;
    try { new Notification('别感冒 · ' + title, { body: body, tag: 'kunkun-reminder' }); } catch (e) { }
  }

  function askNotify() {
    if (!('Notification' in window)) { el.chkNotify.checked = false; return; }
    if (Notification.permission === 'granted') return;
    if (Notification.permission === 'denied') { el.chkNotify.checked = false; return; }
    Notification.requestPermission().then(function (p) { el.chkNotify.checked = (p === 'granted'); })
      .catch(function () { el.chkNotify.checked = false; });
  }

  /* ---------------------------------------------------------- 标题闪烁 */
  let flashTimer = null, flashOn = false;
  /* 「闪光」按用户要求全关：
     · 文字那套彩色错位闪烁已从 CSS 里去掉（见 .alert-title）
     · 任务栏标题也不再一闪一闪，只在提醒期间静态显示「🔔 时间到啦！」
     提醒的存在感交给提示音、宠物动画和系统通知。 */
  function flashTitle(on) {
    if (flashTimer) { clearInterval(flashTimer); flashTimer = null; }
    flashOn = false;
    if (on) { document.title = '🔔 时间到啦！'; return; }
    updateTitle();                       // 关掉提醒后恢复成「下一条提醒倒计时」
  }

  function updateTitle() {
    if (flashTimer || rt.alertId) return;
    let best = null, bestKind = null;
    settings.items.forEach(function (it) {
      if (!it.enabled) return;
      const t = rt.timers[it.id];
      if (!t) return;
      if (best === null || t.remaining < best) { best = t.remaining; bestKind = it; }
    });
    const title = bestKind
      ? fmt(best) + ' ' + (bestKind.emoji || '') + ' 别感冒'
      : '别感冒 · 喝水休息提醒器';
    if (document.title !== title) document.title = title;
  }

  /* ---------------------------------------------------------- 飘字动画 */
  const WORDS = ['唱', '跳', 'rap', '篮球', '🏀', '💧', '中分', '背带裤', '你干嘛~', '哎哟', '休息', '我打球去了'];
  function spawnWords() {
    el.floatWords.innerHTML = '';
    const H = window.innerHeight, W = window.innerWidth;
    /* 卡片的位置：文字要避开它（虽然 CSS 里文字已经在卡片背后、遮不住，
       但生成在卡片底下就白飘了，看不见）。上下两条带 + 左右两条侧栏。 */
    let card = null;
    try { card = el.overlayCard ? el.overlayCard.getBoundingClientRect() : null; } catch (e) { }
    const PAD = 22;
    const bands = [];                       // [from, to]（px）
    if (card) {
      if (card.top - PAD > 44) bands.push([8, card.top - PAD]);
      if (H - (card.bottom + PAD) > 44) bands.push([card.bottom + PAD, H - 12]);
    }
    if (!bands.length) bands.push([8, H - 12]);      // 卡片几乎占满时兜底
    const totalH = bands.reduce(function (a, b) { return a + (b[1] - b[0]); }, 0);

    for (let i = 0; i < 10; i++) {
      const s = document.createElement('span');
      s.textContent = WORDS[Math.floor(Math.random() * WORDS.length)];
      let leftPx = null, topPx = null;
      /* 35% 走侧栏（卡片左右那两条空档，高度随意），其余走上下两条带 */
      if (card && W - card.width > 260 && Math.random() < 0.35) {
        const side = Math.random() < 0.5 ? [6, card.left - 18] : [card.right + 18, W - 6];
        leftPx = side[0] + Math.random() * (side[1] - side[0]);
        topPx = 12 + Math.random() * (H - 44);
      } else {
        let pick = Math.random() * totalH;
        let band = bands[0];
        for (let k = 0; k < bands.length; k++) {
          const h = bands[k][1] - bands[k][0];
          if (pick <= h) { band = bands[k]; break; }
          pick -= h;
        }
        leftPx = W * 0.06 + Math.random() * (W * 0.88);
        topPx = band[0] + Math.random() * (band[1] - band[0]);
      }
      s.style.left = Math.round(leftPx) + 'px';
      s.style.top = Math.round(topPx) + 'px';
      s.style.animationDelay = (Math.random() * 0.45).toFixed(2) + 's';
      s.style.fontSize = (17 + Math.random() * 16).toFixed(0) + 'px';
      el.floatWords.appendChild(s);
    }
  }

  /* ---------------------------------------------------------- 屏幕缩放适配
     ui-scale.js 给出纯函数，主进程给出「当前屏缩放 / 基准屏缩放」。
     页面只负责把内容乘上这个系数 —— 窗口逻辑尺寸由主进程改，两边各管一半，
     不会互相打架（页面改窗口会导致抖动，主进程改内容会跨进程来回）。
     浏览器模式下没有主进程，回落到 devicePixelRatio（基准 1），也能自适应。 */
  const UI_SCALE = window.kunkunUiScale || null;
  const uiScale = (function () {
    let cur = 1;          // 当前界面的缩放系数 k（主进程权威值）
    let real = 1;         // 同 k，但用「真实」显示器缩放算：宠物窗/气泡窗按它定尺寸
    let dpr = 1;          // 当前屏的缩放比例
    let baseDpr = 1;
    let authoritative = false;   // 是否已经拿到主进程给的权威值
    let lastSig = '';

    function fromInfo(info) {
      if (!info) return cur;
      dpr = Number(info.pixelRatio) || dpr;
      baseDpr = Number(info.basePixelRatio) || baseDpr;
      cur = UI_SCALE
        ? UI_SCALE.computeUiScale(dpr, baseDpr)
        : (Number(info.scale) > 0 ? Number(info.scale) : cur);
      real = UI_SCALE
        ? UI_SCALE.computeUiScale(info.realPixelRatio || dpr, baseDpr)
        : cur;
      authoritative = true;      // 之后本地推算不再覆盖它
      return cur;
    }
    /* 兜底：拿不到主进程信息时（浏览器模式/首帧），用本页 devicePixelRatio 推算。
       一旦拿到权威值就只做「是否真的变了」的判断，不再改写 k ——
       否则每次窗口 resize 都会用本地像素比把主进程的结论覆盖掉，
       而跨屏时窗口尺寸先变、devicePixelRatio 后变，这一瞬间覆盖就会算出错的缩放。 */
    function localFallback() {
      if (!UI_SCALE) return cur;
      const p = (typeof window !== 'undefined' && window.devicePixelRatio) || 1;
      dpr = p;
      if (authoritative) return cur;
      const n = UI_SCALE.computeUiScale(p, 1);
      if (Math.abs(n - cur) > 0.001) { cur = n; real = n; }
      return cur;
    }
    return {
      get: function () { return cur; },
      /* 宠物窗/气泡窗是「按物理尺寸摆放的独立窗口」，它们的尺寸只能由真实像素比决定 */
      real: function () { return real; },
      dpr: function () { return dpr; },
      set: fromInfo,
      sync: localFallback,
      attach: function (onChange) {
        if (!native || !native.onDisplayInfo) return;
        native.onDisplayInfo(function (info) {
          const before = cur;
          fromInfo(info);
          /* 只在真的变了的时候重排，避免每次跨屏移动都白跑一次布局 */
          const sig = cur.toFixed(4) + '|' + (window.innerWidth || 0) + 'x' + (window.innerHeight || 0);
          if (sig === lastSig && Math.abs(before - cur) < 0.001) return;
          lastSig = sig;
          onChange();
        });
      }
    };
  })();

  /* ---------------------------------------------------------- 等比缩放 */
  const DESIGN_W = 1180, DESIGN_H = 801;   // 内容设计高（主界面实测，删掉顶部品牌区后的布局高）
  const TITLEBAR_H = 46;                   // 顶部一条（标题栏+标签栏合并）的布局高（见 style.css）
  const MAX_SCALE = 4;

  /* 内容设计高：老版写死 842，实测布局高 862（多出的 20px 是老版就在的余量，
     基准屏上 scale 正好 1.0）。所以这里只做「下限保护」：量出来的比 842 还大就抬高，
     保证以后往界面里加东西不会被裁掉；不然仍旧用 842 ——
     这样基准屏上的观感与老版【完全一致】，跨屏也精确恒定。 */
  let layoutH = DESIGN_H;
  let measured = false;
  /* 量「主界面」那一页的布局高。
     ⚠️ 不能直接量当前打开的那一页：#app 就是主界面本身（见 TAB_PAGES.home），
     停在待办/日记/科研/设置页时它是 hidden 的、scrollHeight 量出来是 0，
     于是 layoutH 会在「实测值」和「默认 801」之间来回跳 —— 界面缩放跟着差 3% 左右，
     同一台机器不同次启动观感不一致（用户报的「有时候字体过小」有这一份）。
     所以量之前先把主界面单独露出来，量完把原来的显示状态还回去。 */
  function measureLayout() {
    const app = $('#app');
    if (!app) return;
    let restored = null;
    try {
      /* 只留主界面可见：其它页先统统藏起来（记下原来的状态，量完还原） */
      const pages = document.querySelectorAll('#view > main.page');
      restored = [];
      for (let i = 0; i < pages.length; i++) {
        restored.push({ el: pages[i], hidden: pages[i].hidden });
        pages[i].hidden = true;
      }
      const appWasHidden = app.hidden;
      app.hidden = false;
      const saved = app.style.transform;
      app.style.transform = 'none';            // 量的是布局尺寸，必须先把缩放摘掉
      const natural = app.scrollHeight || app.offsetHeight || 0;
      app.style.transform = saved;
      app.hidden = appWasHidden;
      /* 只认「设计真的长高了」，而且最多按 +20% 采信：
         列表里条目多了也会把这一页撑高，那是数据不是设计 —— 照单全收会把整个界面缩小。 */
      const cap = Math.round(DESIGN_H * 1.2);
      if (natural > DESIGN_H + 24) layoutH = Math.min(natural, cap);
    } catch (e) {
      /* 量不出来就保持默认设计高，绝不让它把界面缩小 */
    }
    if (restored) {
      restored.forEach(function (r) { r.el.hidden = r.hidden; });
    }
    document.documentElement.dataset.layoutH = String(layoutH);   // 自检与排障读这个值
  }

  /* 宠物本体那一块的尺寸：只在「进入宠物模式」和「改宠物大小」时量一次。
     不在 resize 里量 —— 说话窗口缩放会让 Windows 把尺寸取整成 1px 的偏差，
     重量一次小鸡就会跟着动一下，看着就是闪。 */
  /* 宠物本体那一块的尺寸变量（--pet-w/--pet-h）以前给「主窗口变形」用，
     现在宠物是独立窗口（pet.js 自己按 innerWidth 算），主界面不再需要。 */

  function fitApp() {
    const view = $('#view');
    if (!view) return;
    const k = uiScale.get();
    if (!measured) { measured = true; measureLayout(); }
    /* 设计尺寸是「物理像素」，按 k 换算到本屏的逻辑尺寸后，内容才会在
       不同分辨率/缩放的屏幕上保持一样的物理大小。 */
    const designW = DESIGN_W * k;
    document.documentElement.style.setProperty('--ui-scale', String(k));

    const tb = $('#titlebar');
    /* 顶栏布局高按 1/k 缩，但留 24 DIP 的地板（里面的字和按钮不能无限小）。 */
    const tbH = Math.max(24, Math.round(TITLEBAR_H / k));
    document.documentElement.style.setProperty('--tb-h', tbH + 'px');
    const tbShown = !!(tb && getComputedStyle(tb).display !== 'none');
    if (tb) tb.style.transform = tbShown ? 'scale(' + (1 / k).toFixed(4) + ')' : '';

    /* 顶部只有一条顶栏（标签页并入标题栏了），内容可用高度 = 窗口高 − 顶栏 */
    const topChrome = tbShown ? tbH : 0;
    const availW = Math.max(1, window.innerWidth);
    const availH = Math.max(1, window.innerHeight - topChrome);

    /* ---------------------------------------------------------- 顶栏自适应
       顶栏是「品牌 + 5 个标签 + 日期/时钟/窗口按钮」的一条 flex，标签按钮
       white-space:nowrap 又不会收缩 —— 窗口比设计宽窄的时候它们就会互相压住
       （用户报的「导航栏按钮重叠」）。而窗口确实可能比设计窄：开在分辨率/缩放
       较小的那块屏上时，主进程会把窗口夹进那块屏的工作区（尺寸本来就存不住那么大），
       用户自己把窗口拉小也一样。
       做法：先按原尺寸量一遍「顶栏到底需要多宽」，再按实际可用宽求一个缩放比，
       把它写进 --tb-k，CSS 里所有顶栏尺寸都乘这个系数（自校准，不写死数字）；
       缩到地板 0.78 还塞不下，就依次让出日期、版本号（最不重要的先走）。
       正常宽度（≥ 需求）时 --tb-k 正好是 1，观感和以前一模一样。 */
    const tbK = function () {
      if (!tbShown || !tb) return 1;
      const setK = function (v) {
        document.documentElement.style.setProperty('--tb-k', v.toFixed(4));
      };
      const date = $('#dateLine');
      const ver = $('#tbVer');
      const name = tb.querySelector('.tb-name');
      /* 窗口变宽时要把让出去的东西收回来，所以每次先全部还原 */
      if (date) date.hidden = false;
      if (ver) ver.hidden = false;
      if (name) name.hidden = false;
      const need = function () {
        const left = tb.querySelector('.tb-left');
        const right = tb.querySelector('.tb-right');
        /* 标签那一栏不能用 scrollWidth（它是被 flex 撑开的宽度，不是内容需要的宽度），
           直接累加每个按钮的实际宽 + 间隙 —— 这样「放得下就不缩」，只在真放不下时才收 */
        const btns = tb.querySelectorAll('#tabbar .tab-btn');
        let bar = 0;
        for (let i = 0; i < btns.length; i++) bar += btns[i].offsetWidth;
        if (btns.length > 1) bar += 2 * (btns.length - 1);
        const cs = getComputedStyle(tb);
        const gap = (parseFloat(cs.columnGap) || parseFloat(cs.gap) || 0) * 2;
        const pad = (parseFloat(cs.paddingLeft) || 0) + (parseFloat(cs.paddingRight) || 0);
        return (left ? left.offsetWidth : 0) + bar + (right ? right.offsetWidth : 0) + gap + pad;
      };
      const fitOnce = function () {
        const n = Math.max(1, need());
        const v = Math.max(0.78, Math.min(1, availW / n));
        setK(v);
        return n * v <= availW + 1;
      };
      setK(1);
      if (fitOnce()) return 1;
      if (date) { date.hidden = true; if (fitOnce()) return 0; }
      if (ver) { ver.hidden = true; if (fitOnce()) return 0; }
      if (name) name.hidden = true;
      fitOnce();
      return 0;
    };
    tbK();

    /* 内容高：只用「主界面实测的设计高」这个固定值，故意不看 view.scrollHeight。
       为什么：设置页那张卡的高度是由 --page-view-h 控制的，而 --page-view-h = availH / s。
       如果 s 反过来还依赖 scrollHeight，就成了正反馈 —— 每重排一次卡片就能长高一点、
       s 跟着缩一点，一路缩到整张卡片都塞进窗口才停（表现就是「拖动窗口后卡片不断缩小，
       直到显示出完整的卡片」）。切到设置页那一刻还没自增过，所以看着是正常的。
       改成固定设计高之后，s 只跟窗口尺寸有关：窗口怎么变，整体等比缩放，不会再漂。
       待办页的列表有 max-height:620px，本来就不会比主界面高，所以不会被裁掉。 */
    const designContentH = layoutH * k;

    let s;
    if (UI_SCALE && UI_SCALE.computeContentScale) {
      s = UI_SCALE.computeContentScale(availW, availH, k, designW, designContentH);
    } else {
      s = Math.min(availW / designW, availH / designContentH, 1) * k;
    }
    if (!isFinite(s) || s <= 0) s = 1;
    s = Math.max(0.35, Math.min(MAX_SCALE, s));

    /* 「窗口在设计空间里有多高」—— 待办页要填满它、设置页的卡片拿它当最大高度。
       两处用的都是设计单位，而窗口可用高是 CSS 像素，所以必须除以 s。
       （以前 --page-min-h 直接写 availH，只有 s 恰好等于 1 时才碰巧是对的。） */
    const viewH = Math.max(1, Math.round(availH / s));
    document.documentElement.style.setProperty('--page-min-h', viewH + 'px');

    view.style.top = topChrome + 'px';
    view.style.left = Math.max(0, (availW - designW * s) / 2) + 'px';
    view.style.transform = 'scale(' + s + ')';
    contentScale = s;            // 设置页导航跳转要用它把「视觉坐标」换算回「布局坐标」
    /* 设置页合并成一整张卡片后要整体滚动：把「视口在设计空间里有多高」写成 CSS 变量。
       直接写 vh 在缩放容器里会算歪，所以由 JS 按实际缩放比换算。 */
    document.documentElement.style.setProperty('--page-view-h', viewH + 'px');
    stage.resize();
    alertStage.resize();
  }

  /* #view 当前的 transform scale。设置页的导航跳转要拿它把
     getBoundingClientRect() 的「视觉坐标」换算回滚动容器的「布局坐标」 */
  let contentScale = 1;

  let fitPending = false;
  function requestFit() {
    if (fitPending) return;
    fitPending = true;
    requestAnimationFrame(function () { fitPending = false; fitApp(); });
  }

  /* 换屏 / 改系统缩放：先在本地核对一次 devicePixelRatio（主进程的通知可能还没到），
     再重排。跨屏拖动时 Windows 会先送来 resize，所以这里同时兜住「没收到 IPC」的情况。 */
  let dpiCheckTimer = null;
  function onViewportChanged() {
    uiScale.sync();                 // 只在 devicePixelRatio 真的变了时才改 k
    requestFit();
    /* 有些切屏场景下 resize 送得早、devicePixelRatio 更新得晚，补一次核对 */
    if (dpiCheckTimer) clearTimeout(dpiCheckTimer);
    dpiCheckTimer = setTimeout(function () {
      dpiCheckTimer = null;
      const before = uiScale.get();
      uiScale.sync();
      if (Math.abs(uiScale.get() - before) > 0.001) requestFit();
    }, 150);
  }

  window.addEventListener('resize', onViewportChanged);

  /* ==========================================================================
     备忘 / 待办 / 标签页 / 设置
     --------------------------------------------------------------------------
     · memos：随手记，可勾完成，随时改
     · todos：带「提醒日期 + 时间」，到点弹提醒（复用上面那套提醒弹层）；
       程序没开时错过的，下次打开补提醒一次（可在设置里关掉）
     · 两者都存在 localStorage 的 STORE_KEY.todos 里，一次读写
     ========================================================================== */

  /* ---------------------------------------------------------------- 小工具 */
  function escapeHtml(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function newLocalId(prefix) {
    return prefix + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  }

  /* 时间戳 → “8月17日 15:30” / 跨年时带上年份 */
  function fmtTodoTime(ms) {
    if (!ms) return '未设置';
    const d = new Date(ms);
    const now = new Date();
    const p = n => String(n).padStart(2, '0');
    const ymd = (d.getFullYear() === now.getFullYear() ? '' : d.getFullYear() + '年') +
      (d.getMonth() + 1) + '月' + d.getDate() + '日';
    return ymd + ' ' + p(d.getHours()) + ':' + p(d.getMinutes());
  }

  /* 距现在多久：用于待办列表里的「还有 2 小时」/「已过期 3 小时」 */
  function fmtFromNow(ms) {
    const diff = ms - Date.now();
    const abs = Math.abs(diff);
    const mins = Math.round(abs / 60000);
    let txt;
    if (mins < 60) txt = mins + ' 分钟';
    else if (mins < 60 * 24) txt = Math.round(mins / 60) + ' 小时';
    else txt = Math.round(mins / 1440) + ' 天';
    return diff >= 0 ? '还有 ' + txt : '已过期 ' + txt;
  }

  /* 纯时长（不带「还有 / 已过期」）：延期统计里用 */
  function fmtDur(ms) {
    const mins = Math.max(0, Math.round(+ms / 60000));
    if (mins < 60) return mins + ' 分钟';
    if (mins < 60 * 24) return Math.round(mins / 60) + ' 小时';
    const d = Math.floor(mins / 1440);
    const h = Math.round((mins % 1440) / 60);
    return h ? d + ' 天 ' + h + ' 小时' : d + ' 天';
  }

  const pad2 = n => String(n).padStart(2, '0');
  function localDateValue(d) {
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  }
  function localTimeValue(d) {
    return pad2(d.getHours()) + ':' + pad2(d.getMinutes());
  }

  /* ------------------------------------------------------------ 数据读写 */
  function loadTodoStore() {
    try {
      const raw = JSON.parse(localStorage.getItem(STORE_KEY.todos) || '{}');
      if (Array.isArray(raw.memos)) {
        memos = raw.memos.filter(m => m && m.text).map(function (m) {
          const o = {
            id: String(m.id || newLocalId('m')),
            text: String(m.text).slice(0, 500),
            done: !!m.done,
            at: +m.at || Date.now(),
            dueAt: +m.dueAt || 0,
            /* 完成时间也得存住 —— 以前这里漏了它，重启一次就丢，
               于是「完成得比截止晚多少」永远算不出来，补原因只能按「截止到现在」估。 */
            doneAt: +m.doneAt || 0,
            remindBefore: +m.remindBefore || 0,
            remindEvery: +m.remindEvery || 0,
            remindAt: +m.remindAt || 0,
            cat: String(m.cat || ''),
            /* 逾期记录（过了截止没完成时记的，原因在逾期提醒弹窗里填） */
            lateCount: +m.lateCount || 0,
            lateMs: +m.lateMs || 0,
            lateReason: String(m.lateReason || ''),
            lateOpen: !!m.lateOpen,
            lateLog: Array.isArray(m.lateLog) ? m.lateLog.slice(-20) : [],
            /* 已经记过逾期的那个截止时间（去重键：同一个期限只记一次） */
            lateDue: +m.lateDue || 0,
            /* 延期记录：你把截止时间往后挪了几次 */
            extCount: +m.extCount || 0,
            extLog: Array.isArray(m.extLog) ? m.extLog.slice(-50) : []
          };
          /* 修补老数据里的「假延期」：早先的 bug 会把截止前点「10 分钟后再说」也记一笔，
             这些记录 lateCount 有值、lateMs 却是 0（没真拖时间）。留着的话卡片会显示
             「延期 N 次」、还一直要人补原因。真延期过一定有 lateMs > 0，所以整组清掉。 */
          /* 只清「假延期」这一件事是有据可查的：lateCount 有值、lateMs 却是 0。
             ⚠️ 反过来「写过原因 → 就当延期过」这件事绝对不能做：用户会被程序追问时
             随手写一句，而那可能根本不是延期。真实例子：「填写博士学位信息」截止
             09-28 15:41，11:45 就已经完成了（老存档里 done=true 有据），原因「忘了」
             纯粹是被弹窗问出来的 —— 照「有原因就补账」处理会平白冤枉一条。
             能证明延期过的只有两样：lateMs > 0 的真实记录，或者 doneAt 晚于 dueAt。 */
          if ((+o.lateCount || 0) > 0 && !((+o.lateMs || 0) > 0)) {
            o.lateCount = 0;
            o.lateMs = 0;
            o.lateReason = '';
            o.lateOpen = false;
            o.lateLog = [];
            o.lateDue = 0;
          }
          /* 老数据平移当起点：以前没有 lateDue 这个去重键，就先认「现有这一笔记的是当前
             这个截止时间」，否则一读盘就会把同一次逾期再记一遍。只对已经有记录的做。 */
          if ((+o.lateCount || 0) > 0 && !o.lateDue && o.dueAt) o.lateDue = o.dueAt;
          return o;
        });
      }
      if (Array.isArray(raw.todos)) {
        todos = raw.todos.filter(t => t && t.text).map(function (t) {
          return {
            id: String(t.id || newLocalId('t')),
            text: String(t.text).slice(0, 60),
            done: !!t.done,
            at: +t.at || Date.now(),
            dueAt: +t.dueAt || 0,
            /* 完成时间也要存住：已完成那栏按它排序，「最近一周完成的」也靠它判断。
               以前这里没存，重启后所有已完成待办都变成「没有完成时间」。 */
            doneAt: +t.doneAt || 0,
            remindAt: +t.remindAt || 0,
            prio: normPrio(t.prio),
            repeat: normRepeat(t.repeat),
            notify: t.notify !== false,
            cat: String(t.cat || ''),
            /* 待办也有逾期 / 延期两个计数器（口径和备忘完全一样，见 recordLate / recordExtend） */
            lateCount: +t.lateCount || 0,
            lateMs: +t.lateMs || 0,
            lateLog: Array.isArray(t.lateLog) ? t.lateLog.slice(-20) : [],
            lateDue: +t.lateDue || 0,
            extCount: +t.extCount || 0,
            extLog: Array.isArray(t.extLog) ? t.extLog.slice(-50) : []
          };
        });
      }
    } catch (e) { /* 坏数据就当没有 */ }
  }

  function saveTodoStore() {
    try {
      localStorage.setItem(STORE_KEY.todos, JSON.stringify({ memos: memos, todos: todos }));
    } catch (e) { }
    pushCalTodos();
  }

  /* ------------------------------------------------------------ 给论文监控用的桥
     papers.js（我的投稿）要把「还没了结的截止」写成备忘 —— 让日历上能看到、能提前提醒。
     ⚠️ 它绝不能自己去写 kunkun.todos.v1：备忘在本模块的内存里，外面直接写盘，
        本模块下次一保存就把外面的改动覆盖掉（用户的返修时间就这么丢过一次）。
     所以统一走这里。**只做单向**：这里永远不改投稿的任何事件。
     dueAt 传 0 = 只保证这条备忘存在、文本对，别动它现有的截止时间（免得把用户自己延期的改回去）。 */
  window.KUNKUN_MEMOS = {
    upsert: function (id, text, dueAt, remindBefore, forceDue) {
      const due = +dueAt || 0;
      const t = String(text == null ? '' : text).slice(0, 500);
      let m = memos.filter(function (x) { return x.id === id; })[0];
      let changed = false;
      if (!m) {
        memos.push({
          id: id, text: t, done: false, at: Date.now(), dueAt: due, doneAt: 0,
          remindBefore: +remindBefore || 0, remindEvery: 0, remindAt: 0, cat: '',
          lateCount: 0, lateMs: 0, lateReason: '', lateOpen: false, lateLog: [], lateDue: 0,
          extCount: 0, extLog: []
        });
        m = memos[memos.length - 1];
        changed = true;
      } else {
        if (m.text !== t) { m.text = t; changed = true; }
        if (forceDue && due && m.dueAt !== due) {
          m.dueAt = due;
          /* 期限变了，备忘自己的"逾期去重键"跟着重置，免得把同一次逾期算两遍 */
          m.lateDue = 0;
          /* 只有"截止真的变了"才把它重新变回未完成。
             你在备忘里点了「完成」、之后同步只是刷新文字，不能把完成状态抹掉
             （那会导致它又冒出来提醒你 —— 和改分类抹掉完成是同一类坑）。 */
          if (m.done) { m.done = false; m.doneAt = 0; }
          changed = true;
        }
      }
      /* ⚠️ remindAt 必须在这里算出来：备忘的提醒是 checkMemoDue 按 remindAt 扫的，
         remindAt 一直是 0 就永远不会弹（这条备忘只能靠列表/日历/桌宠气泡看见）。
         以前只有用户在备忘弹窗里点保存才会算，投稿联动生成的备忘没人点过，
         于是「提前一天提醒」这句承诺是空的 —— 自检 ppsmoke 也测不出来（它只查备忘条数）。 */
      const wantRemind = m.done ? 0 : nextMemoRemind({ dueAt: m.dueAt, remindBefore: m.remindBefore, remindEvery: m.remindEvery, done: false });
      if (m.remindAt !== wantRemind) { m.remindAt = wantRemind; changed = true; }
      if (changed) saveTodoStore();
      return changed;
    },
    finish: function (id, text, doneAt) {
      const m = memos.filter(function (x) { return x.id === id; })[0];
      if (!m) return false;
      const t = (text == null) ? null : String(text).slice(0, 500);
      /* 完成时间用投稿那边给的真实日期（投稿那天 / 交返修稿那天）——
         日历是按完成日落格的，这里落错日子就白搭。
         没有给日期（比如论文直接进了终态）才退回当前时间。 */
      const at = +doneAt || Date.now();
      let changed = false;
      /* 顺带把文本刷新 —— 论文改了标题之后，旧备忘不能一直挂着老标题 */
      if (t && m.text !== t) { m.text = t; changed = true; }
      if (!m.done) { m.done = true; m.doneAt = at; changed = true; }
      else if (at && m.doneAt !== at) { m.doneAt = at; changed = true; }
      if (changed) saveTodoStore();
      return changed;
    },
    remove: function (id) {
      const i = memos.findIndex(function (x) { return x.id === id; });
      if (i < 0) return false;
      memos.splice(i, 1);
      saveTodoStore();
      return true;
    },
    list: function () {
      return memos.map(function (m) { return { id: m.id, text: m.text, dueAt: m.dueAt, done: m.done }; });
    }
  };

  /* ------------------------------------------------------------ 分类
     待办和备忘共用同一套分类：{ id, name, color }，单独存一份。
     条目上只记 cat: '<分类 id>'（空串 = 未分类），所以删掉分类不用去改条目，
     那些条目自然变成「未分类」。 */
  const CAT_COLORS = ['#4A9BD4', '#6FB56B', '#E8B843', '#D99B5F', '#B47FD1', '#4FB3A8', '#E07A6B', '#7FA8D9'];
  let cats = [];
  let catBarOpen = false;          // 待办页最下面那条「🗂 分类管理」展开着吗（默认收起，不跨重启）
  let catFilter = { memo: '', todo: '' };    // '' = 全部；'__none' = 未分类
  let catToast = 0;

  function loadCats() {
    cats = [];
    try {
      const raw = JSON.parse(localStorage.getItem(STORE_KEY.cats) || '[]');
      if (Array.isArray(raw)) {
        cats = raw.filter(function (c) { return c && c.id && c.name; }).map(function (c, i) {
          return {
            id: String(c.id),
            name: String(c.name).slice(0, 12),
            color: /^#[0-9a-fA-F]{6}$/.test(c.color) ? c.color : CAT_COLORS[i % CAT_COLORS.length]
          };
        });
      }
    } catch (e) { cats = []; }
    /* 筛选里选的那个分类可能已经没了（比如在别处删的），回到「全部」 */
    if (catFilter.memo && catFilter.memo !== '__none' && !catById(catFilter.memo)) catFilter.memo = '';
    if (catFilter.todo && catFilter.todo !== '__none' && !catById(catFilter.todo)) catFilter.todo = '';
  }

  function saveCats() {
    try { localStorage.setItem(STORE_KEY.cats, JSON.stringify(cats)); } catch (e) { }
  }

  function catById(id) {
    for (let i = 0; i < cats.length; i++) if (cats[i].id === id) return cats[i];
    return null;
  }
  function catOf(item) { return item && item.cat ? catById(item.cat) : null; }
  function newCatId() { return 'c' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }

  /* 一个分类被多少条内容用着（删之前提示用，删除不会动内容） */
  function catUsage(id) {
    let n = 0;
    memos.forEach(function (m) { if (m.cat === id) n++; });
    todos.forEach(function (t) { if (t.cat === id) n++; });
    return n;
  }

  /* 弹窗下拉里那一项的取值：选中它 = 就地新建一个分类（不是真分类 id） */
  const CAT_NEW_VALUE = '__new';

  /* 弹窗里的分类下拉：第一项「未分类」，最后一项「＋ 新建分类…」（选中它展开一行就地新建）。
     分类只有一套（cats），新建也只走 createCat 一个入口 —— 这里只是把入口挪到手边；
     改名 / 换色 / 删除仍然只在待办页的「🗂 分类管理」里做。 */
  function fillCatSelect(sel, cur) {
    if (!sel) return;
    sel.innerHTML = '';
    const o0 = document.createElement('option');
    o0.value = '';
    o0.textContent = '未分类';
    sel.appendChild(o0);
    cats.forEach(function (c) {
      const o = document.createElement('option');
      o.value = c.id;
      o.textContent = c.name;
      sel.appendChild(o);
    });
    const oNew = document.createElement('option');
    oNew.value = CAT_NEW_VALUE;
    oNew.textContent = '＋ 新建分类…';
    sel.appendChild(oNew);
    sel.value = (cur && catById(cur)) ? cur : '';
    /* 每次打开弹窗都把「就地新建」那一行收起来 */
    const row = document.getElementById(sel.id === 'memoCat' ? 'memoCatNewRow' : 'todoCatNewRow');
    if (row) row.hidden = true;
  }

  /* 某个条目在当前筛选下该不该显示 */
  function catMatch(item, which) {
    const f = catFilter[which];
    if (!f) return true;
    if (f === '__none') return !catOf(item);
    return item.cat === f;
  }

  /* 列表上方的分类筛选条（一个分类都没有时不显示） */
  function renderCatFilter(which) {
    const box = which === 'todo' ? el.todoCatFilter : el.memoCatFilter;
    if (!box) return;
    const list = which === 'todo' ? todos : memos;
    if (!cats.length) { box.hidden = true; box.innerHTML = ''; return; }
    const cur = catFilter[which];
    const parts = [{ v: '', label: '全部', color: '' }];
    cats.forEach(function (c) { parts.push({ v: c.id, label: c.name, color: c.color }); });
    if (list.some(function (x) { return !catOf(x); })) {
      parts.push({ v: '__none', label: '未分类', color: '#C7D2DA' });
    }
    box.hidden = false;
    box.innerHTML = parts.map(function (p) {
      return '<button class="cat-chip' + (cur === p.v ? ' on' : '') + '" data-cat="' + p.v + '">' +
        (p.color ? '<i class="cc-dot" style="background:' + p.color + '"></i>' : '') +
        escapeHtml(p.label) + '</button>';
    }).join('');
  }

  function catMsg(html) {
    if (!el.catMsg) return;
    el.catMsg.innerHTML = html;
    el.catMsg.hidden = false;
    if (catToast) clearTimeout(catToast);
    catToast = setTimeout(function () { if (el.catMsg) el.catMsg.hidden = true; }, 4000);
  }

  /* 设置页里的分类管理：改名 / 换色 / 删除（名字用 textContent 填，防注入） */
  function renderCatManage() {
    if (!el.catManage) return;
    if (!cats.length) {
      el.catManage.innerHTML = '<div class="cat-empty">还没有分类。在下面新建一个，比如「工作」。</div>';
      return;
    }
    el.catManage.innerHTML = cats.map(function (c) {
      return '<div class="cat-item" data-id="' + c.id + '">' +
        '<span class="cat-dot" style="background:' + c.color + '"></span>' +
        '<span class="cat-name"></span>' +
        '<span class="cat-count">' + catUsage(c.id) + ' 条</span>' +
        '<input type="color" data-role="color" value="' + c.color + '" title="换个颜色">' +
        '<button class="cat-btn" data-role="rename">改名</button>' +
        '<button class="cat-btn del" data-role="del">删除</button>' +
        /* 改名走这一行（点「改名」时露出来）。⚠️ 不能用 window.prompt：
           Electron 的渲染进程把它换成了一个必抛的实现（"prompt() is not supported."），
           点了会直接抛异常、改名永远不生效。 */
        '<span class="cat-edit">' +
        '<input type="text" class="cat-edit-input" maxlength="12" placeholder="分类名字，最多 12 个字">' +
        '<button class="cat-btn" data-role="rename-ok">保存</button>' +
        '<button class="cat-btn" data-role="rename-cancel">取消</button>' +
        '</span>' +
        '</div>';
    }).join('');
    const rows = el.catManage.querySelectorAll('.cat-item');
    for (let i = 0; i < rows.length; i++) {
      const c = catById(rows[i].dataset.id);
      if (c) rows[i].querySelector('.cat-name').textContent = c.name;
    }
  }

  /* 点「改名」：这一行换成输入框（原来的名字带出来、全选，直接打字即可） */
  function startCatRename(row, c) {
    if (!row || !c) return;
    row.classList.add('editing');
    const inp = row.querySelector('.cat-edit-input');
    if (!inp) return;
    inp.value = c.name;
    setTimeout(function () { try { inp.focus(); inp.select(); } catch (e) { } }, 20);
  }

  /* 保存改名：空名 / 重名都不放行（留在输入框里继续改），成功才重画 */
  function commitCatRename(row, c) {
    if (!row || !c) return;
    const inp = row.querySelector('.cat-edit-input');
    const v = String((inp && inp.value) || '').trim().slice(0, 12);
    if (!v) { catMsg('名字不能是空的'); try { inp.focus(); } catch (e) { } return; }
    if (v !== c.name && cats.some(function (x) { return x.id !== c.id && x.name === v; })) {
      catMsg('已经有叫「' + escapeHtml(v) + '」的分类了');
      try { inp.focus(); } catch (e) { }
      return;
    }
    if (v !== c.name) {
      c.name = v;
      saveCats();
      renderCats();
      catMsg('已改名为「' + escapeHtml(v) + '」');
    } else {
      renderCatManage();      // 名字没变：退出编辑态就行
    }
  }

  /* 分类变了（改名/换色/删除/新建）→ 管理区 + 两个列表一起重画 */
  function renderCats() {
    renderCatManage();
    renderMemos();
    renderTodos();
  }

  /* 新建一个分类 —— 待办页「🗂 分类管理」里的「＋ 新建分类」和弹窗下拉里的
     「＋ 新建分类…」共用这一个入口（用户要的就是「下拉能建，但管理仍在分类管理里」）。
     名字空 / 重名返回 null，并通过 msgFn 给出提示（管理区用 catMsg，弹窗里用底部那行字幕）。 */
  function createCat(rawName, msgFn) {
    const v = String(rawName || '').trim().slice(0, 12);
    const say = function (m) { if (msgFn) msgFn(m); };
    if (!v) { say('先写个分类名字'); return null; }
    if (cats.some(function (c) { return c.name === v; })) {
      say('已经有叫「' + escapeHtml(v) + '」的分类了');
      return null;
    }
    const c = { id: newCatId(), name: v, color: CAT_COLORS[cats.length % CAT_COLORS.length] };
    cats.push(c);
    saveCats();
    renderCats();
    say('已新建分类「' + escapeHtml(v) + '」');
    Sound.click();
    return c;
  }

  /* 把待办推给桌面日历窗（只推日历要用的字段；没设日期的待办不进日历）。
     链路：渲染进程 → 主进程（缓存）→ 日历窗；日历窗打开时会自己来要一次。 */
  function pushCalTodos() {
    if (!native || !native.calTodos) return;
    native.calTodos(todos.filter(function (t) { return t && t.dueAt; }).map(function (t) {
      return {
        id: t.id, text: t.text, done: !!t.done, dueAt: t.dueAt,
        prio: normPrio(t.prio),
        /* 重复规则一起推给日历：格子里挂个 🔁，当天清单里写明"每周一"这种 */
        repeat: t.repeat || null,
        repeatText: t.repeat ? repeatLabel(t.repeat) : ''
      };
    }));
    /* 左边那一栏的备忘录跟着一起推（存盘就推，两边永远一致）。
       ⚠️ doneAt 必须一起推：日历里「已完成的备忘按完成那一天落格」就是靠它算的
       （cal.js 的 whenOf = doneAt || dueAt）。以前这里只推了 dueAt，于是那条规则
       永远退回按截止日放，等于没生效（自检 cal-4d 就是抓这个的）。 */
    if (native.calMemos) {
      native.calMemos(memos.map(function (m) {
        return {
          id: m.id, text: m.text, done: !!m.done, at: m.at || 0,
          dueAt: m.dueAt || 0, doneAt: m.doneAt || 0
        };
      }));
    }
  }

  /* 桌面日历的主题 / 不透明度：设置页改一下就推一次（主进程再转发给日历窗） */
  function pushCalStyle() {
    if (!native || !native.calStyle) return;
    native.calStyle({
      theme: settings.calTheme,
      opacity: settings.calOpacity,
      scale: settings.calScale,
      locked: settings.calLocked
    });
  }

  /* 设置页里那两条控件按当前值画一遍（初始化 + 日历里切了主题时同步） */
  function paintCalStyle() {
    if (el.calThemeSeg) {
      const btns = el.calThemeSeg.querySelectorAll('button');
      for (let i = 0; i < btns.length; i++) {
        btns[i].classList.toggle('on', btns[i].dataset.theme === settings.calTheme);
      }
    }
    if (el.calOpa) el.calOpa.value = String(settings.calOpacity);
    if (el.calOpaOut) el.calOpaOut.textContent = settings.calOpacity + '%';
  }

  /* ------------------------------------------------------------ 日记
     存储：{ 'yyyy-mm-dd': '正文' }，一天一篇。写空 = 那天删掉（列表里也就不显示了）。 */

  function diaryKeyOf(d) {
    const p = n => String(n).padStart(2, '0');
    const x = d || new Date();
    return x.getFullYear() + '-' + p(x.getMonth() + 1) + '-' + p(x.getDate());
  }

  function loadDiary() {
    diaryDayKey = diaryKeyOf();
    try {
      const raw = JSON.parse(localStorage.getItem(STORE_KEY.diary) || '{}');
      diary = {};
      if (raw && typeof raw === 'object') {
        Object.keys(raw).forEach(function (k) {
          if (!/^\d{4}-\d{2}-\d{2}$/.test(k)) return;          // 只认标准日期键
          const t = String(raw[k] == null ? '' : raw[k]);
          if (t.trim()) diary[k] = t.slice(0, 20000);          // 空的不留
        });
      }
    } catch (e) { diary = {}; }
  }

  function saveDiary() {
    try { localStorage.setItem(STORE_KEY.diary, JSON.stringify(diary)); } catch (e) { }
  }

  /* 写某一天：内容为空就把那天的键删掉 */
  function setDiary(key, text) {
    const t = String(text == null ? '' : text);
    if (t.trim()) diary[key] = t;
    else delete diary[key];
    saveDiary();
  }

  /* 按日期排出来：今天永远第一张，然后越新的越靠前（往下翻是以前）。
     正在编辑的那天（比如刚「补写」的空日子）也要露出来，不然它没有卡片可编辑。 */
  function sortedDiaryKeys() {
    const today = diaryKeyOf();
    const older = Object.keys(diary)
      .filter(function (k) { return k !== today; })
      .sort(function (a, b) { return a < b ? 1 : (a > b ? -1 : 0); });
    if (diaryEditKey && diaryEditKey !== today && older.indexOf(diaryEditKey) < 0) {
      older.push(diaryEditKey);
      older.sort(function (a, b) { return a < b ? 1 : (a > b ? -1 : 0); });
    }
    return [today].concat(older);      // ⚠️ 今天必须在最前面（自检里踩过一次：concat 到后面去了）
  }

  /* 农历（和桌面日历一个来源：Chromium 自带的 ICU 中国农历） */
  const diaryLunarFmt = (function () {
    try {
      const f = new Intl.DateTimeFormat('zh-CN-u-ca-chinese', { month: 'long', day: 'numeric' });
      const probe = f.formatToParts(new Date(2026, 1, 17));
      const ok = probe.some(function (p) { return p.type === 'month' && p.value.indexOf('月') >= 0; }) &&
        probe.some(function (p) { return p.type === 'day'; });
      return ok ? f : null;
    } catch (e) { return null; }
  })();
  const LUNAR_DAY = ['', '初一', '初二', '初三', '初四', '初五', '初六', '初七', '初八', '初九',
    '初十', '十一', '十二', '十三', '十四', '十五', '十六', '十七', '十八', '十九',
    '二十', '廿一', '廿二', '廿三', '廿四', '廿五', '廿六', '廿七', '廿八', '廿九', '三十'];
  function diaryLunar(d) {
    if (!diaryLunarFmt) return '';
    try {
      const parts = diaryLunarFmt.formatToParts(d);
      let mon = '', day = 0;
      parts.forEach(function (p) {
        if (p.type === 'month') mon = p.value;
        else if (p.type === 'day') day = parseInt(p.value, 10) || 0;
      });
      if (!day) return '';
      return day === 1 ? mon : (LUNAR_DAY[day] || '');
    } catch (e) { return ''; }
  }

  /* 日记页副标题：随机显示一句「惜时 / 自省」的古诗词（每次进这一页换一句）。
     出处都核对过，别随手改文案 —— 引错了比不引还难看。 */
  const DIARY_QUOTES = [
    { t: '苟日新，日日新，又日新。', s: '《礼记·大学》' },
    { t: '吾日三省吾身。', s: '《论语·学而》' },
    { t: '君子博学而日参省乎己，则知明而行无过矣。', s: '《荀子·劝学》' },
    { t: '悟已往之不谏，知来者之可追。', s: '陶渊明《归去来兮辞》' },
    { t: '有则改之，无则加勉。', s: '朱熹《论语集注》' },
    { t: '盛年不重来，一日难再晨。及时当勉励，岁月不待人。', s: '陶渊明《杂诗》' },
    { t: '少年易老学难成，一寸光阴不可轻。', s: '朱熹《偶成》' },
    { t: '一寸光阴一寸金，寸金难买寸光阴。', s: '《增广贤文》' },
    { t: '明日复明日，明日何其多。我生待明日，万事成蹉跎。', s: '明·钱福《明日歌》' },
    { t: '少壮不努力，老大徒伤悲。', s: '汉乐府《长歌行》' },
    { t: '黑发不知勤学早，白首方悔读书迟。', s: '颜真卿《劝学》' },
    { t: '莫等闲，白了少年头，空悲切。', s: '岳飞《满江红》' },
    { t: '逝者如斯夫，不舍昼夜。', s: '《论语·子罕》' },
    { t: '锲而不舍，金石可镂。', s: '《荀子·劝学》' },
    { t: '不积跬步，无以至千里。', s: '《荀子·劝学》' },
    { t: '业精于勤，荒于嬉；行成于思，毁于随。', s: '韩愈《进学解》' },
    { t: '天行健，君子以自强不息。', s: '《周易·乾》' },
    { t: '静以修身，俭以养德。', s: '诸葛亮《诫子书》' },
    { t: '莫道桑榆晚，为霞尚满天。', s: '刘禹锡《酬乐天咏老见示》' }
  ];
  let diaryQuoteIdx = -1;
  function updateDiaryQuote() {
    if (!el.diaryQuote) return;
    /* 尽量别连着两次抽到同一句 */
    let i = Math.floor(Math.random() * DIARY_QUOTES.length);
    if (DIARY_QUOTES.length > 1 && i === diaryQuoteIdx) i = (i + 1) % DIARY_QUOTES.length;
    diaryQuoteIdx = i;
    const q = DIARY_QUOTES[i];
    el.diaryQuote.innerHTML = '';
    el.diaryQuote.textContent = '「' + q.t + '」 —— ' + q.s;
  }

  /* 日记字号：写成 CSS 变量挂在日记页上（正文和输入框都读它）。
     ⚠️ 调字号【不要】重排列表：正在编辑还没保存的旧日记会被重排冲掉，
     改个 CSS 变量就够了，现有元素会自己跟着变。
     档位：12/14/16/18/20/22/24（16 是标准档，往上一路开到 24）。 */
  const DIARY_FS_STEPS = [12, 14, 16, 18, 20, 22, 24];
  const DIARY_FS_MIN = DIARY_FS_STEPS[0];
  const DIARY_FS_MAX = DIARY_FS_STEPS[DIARY_FS_STEPS.length - 1];
  function applyDiaryFont() {
    const n = Math.min(DIARY_FS_MAX, Math.max(DIARY_FS_MIN, Math.round(+settings.diaryFont || 16)));
    settings.diaryFont = n;
    if (el.pageDiary) el.pageDiary.style.setProperty('--diary-fs', n + 'px');
    if (el.dfVal) el.dfVal.textContent = n;
    const i = DIARY_FS_STEPS.indexOf(n);
    if (el.dfMinus) el.dfMinus.disabled = (i <= 0);
    if (el.dfPlus) el.dfPlus.disabled = (i >= DIARY_FS_STEPS.length - 1);
  }
  function stepDiaryFont(dir) {
    const cur = Math.min(DIARY_FS_MAX, Math.max(DIARY_FS_MIN, Math.round(+settings.diaryFont || 16)));
    let i = DIARY_FS_STEPS.indexOf(cur);
    if (i < 0) {                       // 万一存了个不在档位里的值，先归到最近的档
      i = 0;
      for (let k = 0; k < DIARY_FS_STEPS.length; k++) if (DIARY_FS_STEPS[k] <= cur) i = k;
    }
    const next = DIARY_FS_STEPS[Math.max(0, Math.min(DIARY_FS_STEPS.length - 1, i + dir))];
    if (next === cur) return;
    settings.diaryFont = next;
    applyDiaryFont();
    saveSettings();
    Sound.click();
  }

  function renderDiary() {
    if (!el.diaryList) return;
    const todayKey = diaryKeyOf();
    const keys = sortedDiaryKeys();
    el.diaryList.innerHTML = '';

    /* 一篇都没有时给个引导（今天的卡片还是要显示的，直接就能写） */
    const anyContent = keys.some(function (k) { return !!diary[k]; });
    if (!anyContent) {
      const tip = document.createElement('div');
      tip.className = 'diary-empty';
      tip.innerHTML = '还没写过日记。<br>就在下面这张今天的卡片里写吧，边写边自动存。';
      el.diaryList.appendChild(tip);
    }

    keys.forEach(function (key) {
      const d = new Date(key + 'T00:00:00');
      const isToday = key === todayKey;
      const text = diary[key] || '';
      /* 输入框什么时候出现：
         · 旧日记：点了「编辑」才出现（不点就是只读，防误改）
         · 今天：还没写的时候直接就是输入框（每天进来就能写）；一旦有内容就变只读，
           想改再点「编辑」—— 免得手一滑把写好的东西改了 */
      const typingToday = isToday && !text.trim();
      const editing = typingToday || diaryEditKey === key;

      const item = document.createElement('div');
      item.className = 'diary-item' + (isToday ? ' today' : '') + (editing ? ' editing' : '');
      item.dataset.key = key;

      const head = document.createElement('div');
      head.className = 'diary-head';
      const wk = '日一二三四五六'[d.getDay()];
      head.innerHTML = '<span class="diary-date"></span><span class="diary-wd"></span>';
      head.querySelector('.diary-date').textContent = (d.getMonth() + 1) + '月' + d.getDate() + '日';
      /* 今年不写年份（写日记的大多是最近的），翻到去年的才标一下 */
      const thisYear = new Date().getFullYear();
      head.querySelector('.diary-wd').textContent = (isToday ? '今天 · ' : '') + '周' + wk +
        (d.getFullYear() !== thisYear ? ' · ' + d.getFullYear() + '年' : '');
      const lu = diaryLunar(d);
      if (lu) {
        const span = document.createElement('span');
        span.className = 'diary-lunar';
        span.textContent = lu;
        head.appendChild(span);
      }
      const tools = document.createElement('div');
      tools.className = 'diary-tools';
      if (editing && !typingToday) {
        /* 正在改（旧日记，或点了「编辑」的今天）：给「保存 / 取消」，不靠失焦保存 */
        tools.innerHTML = '<button data-role="save" class="ok">保存</button>' +
          '<button data-role="cancel">取消</button>' +
          '<button data-role="del" class="del" title="删掉这一天的日记">删除</button>';
      } else {
        /* 只读状态：旧日记和「已经写过的今天」都走这里 —— 统一成「点编辑才能改」 */
        tools.innerHTML = (typingToday ? '' : '<button data-role="edit" title="改这一天的日记">编辑</button>') +
          '<button data-role="del" class="del" title="删掉这一天的日记">删除</button>';
      }
      head.appendChild(tools);
      item.appendChild(head);

      if (editing) {
        const ta = document.createElement('textarea');
        ta.className = 'diary-edit';
        ta.placeholder = isToday ? '今天干了什么？随手写两句…' : '（这一天的日记）';
        ta.value = text;
        ta.dataset.key = key;
        item.appendChild(ta);
        if (!typingToday) {
          const hint = document.createElement('p');
          hint.className = 'diary-hint';
          hint.textContent = '改完点「保存」，或者按 Esc 取消';
          item.appendChild(hint);
        }
      } else {
        const body = document.createElement('div');
        body.className = 'diary-body' + (text ? '' : ' empty');
        body.textContent = text || '（这天没写）';
        item.appendChild(body);
      }
      el.diaryList.appendChild(item);
      const ta = item.querySelector('.diary-edit');
      if (ta) bindDiaryInput(ta, typingToday);
    });

    /* 打开日记页时，今天的输入框放在最上面，不用自动聚焦（免得一进来就弹键盘/滚动） */
    if (el.diaryList.scrollTop) el.diaryList.scrollTop = 0;
  }

  /* 日记页的点击：旧日记要显式点「编辑」才进编辑（点正文不算，免得误触改坏），
     编辑中给「保存 / 取消」；每张卡片的「删除」删那天 */
  function bindDiaryPage() {
    if (!el.diaryList) return;
    el.diaryList.addEventListener('click', function (e) {
      const item = e.target.closest ? e.target.closest('.diary-item') : null;
      if (!item || !item.dataset.key) return;
      const key = item.dataset.key;
      const btn = e.target.closest ? e.target.closest('button[data-role]') : null;
      if (!btn) return;                       // 点正文不做事（以前是点了就进编辑，容易误触）
      const role = btn.dataset.role;
      if (role === 'del') { deleteDiaryDay(key); return; }
      if (role === 'edit') {
        diaryEditKey = key;
        renderDiary();
        const ta = el.diaryList.querySelector('.diary-item[data-key="' + key + '"] .diary-edit');
        if (ta) { try { ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length); } catch (err) { } }
        return;
      }
      if (role === 'save') {
        const ta = el.diaryList.querySelector('.diary-item[data-key="' + key + '"] .diary-edit');
        if (ta) setDiary(key, ta.value);
        diaryEditKey = '';
        renderDiary();
        Sound.click();
        setCaption('这一天的日记已保存');
        return;
      }
      if (role === 'cancel') {
        diaryEditKey = '';
        renderDiary();
      }
    });
    if (el.btnDiaryExport) {
      el.btnDiaryExport.addEventListener('click', function () { Sound.click(); openDiaryExportDialog(); });
    }
    /* 补写某天：选日期 → 那天的卡片亮出来直接写（写完点保存） */
    if (el.btnDiaryBackfill) {
      el.btnDiaryBackfill.addEventListener('click', function () { Sound.click(); openDiaryBackfill(); });
    }
    if (el.dbOk) el.dbOk.addEventListener('click', function () { Sound.click(); doDiaryBackfill(); });
    if (el.dbCancel) el.dbCancel.addEventListener('click', closeDiaryBackfill);
    if (el.dbClose) el.dbClose.addEventListener('click', closeDiaryBackfill);
    if (el.diaryBackfillOverlay) {
      el.diaryBackfillOverlay.addEventListener('click', function (e) {
        if (e.target === el.diaryBackfillOverlay) closeDiaryBackfill();
      });
    }
    /* 导出对话框：起始/结束日期、快捷范围、篇数提示 */
    [el.deFrom, el.deTo].forEach(function (inp) {
      if (inp) inp.addEventListener('change', paintDiaryExportHint);
    });
    if (el.deQuick) {
      el.deQuick.addEventListener('click', function (e) {
        const b = e.target.closest ? e.target.closest('button[data-days],button[data-all]') : null;
        if (!b) return;
        const keys = Object.keys(diary).sort();
        if (b.dataset.all) {
          if (el.deFrom) el.deFrom.value = keys[0] || '';
          if (el.deTo) el.deTo.value = keys[keys.length - 1] || '';
        } else {
          const days = Math.max(1, parseInt(b.dataset.days, 10) || 7);
          const end = new Date();
          const start = new Date();
          start.setDate(start.getDate() - (days - 1));
          if (el.deFrom) el.deFrom.value = diaryKeyOf(start);
          if (el.deTo) el.deTo.value = diaryKeyOf(end);
        }
        paintDiaryExportHint();
        Sound.click();
      });
    }
    if (el.deOk) el.deOk.addEventListener('click', function () { Sound.click(); doDiaryExport(); });
    if (el.deCancel) el.deCancel.addEventListener('click', closeDiaryExportDialog);
    if (el.deClose) el.deClose.addEventListener('click', closeDiaryExportDialog);
    if (el.diaryExportOverlay) {
      el.diaryExportOverlay.addEventListener('click', function (e) {
        if (e.target === el.diaryExportOverlay) closeDiaryExportDialog();
      });
    }
  }

  /* ------------------------------------------------------- 导出（选日期范围） */
  function diaryKeysInRange(from, to) {
    return Object.keys(diary).filter(function (k) {
      return (!from || k >= from) && (!to || k <= to);
    }).sort();                                  // 按时间正序，读起来顺
  }

  function paintDiaryExportHint() {
    if (!el.deHint) return;
    const from = el.deFrom ? el.deFrom.value : '';
    const to = el.deTo ? el.deTo.value : '';
    const n = diaryKeysInRange(from, to).length;
    el.deHint.textContent = n
      ? ('这个范围里有 ' + n + ' 篇' + (from || to ? '' : '（全部）'))
      : '这个范围里还没有日记';
  }

  function openDiaryExportDialog() {
    if (!el.diaryExportOverlay) return;
    const keys = Object.keys(diary).sort();
    if (!keys.length) { setCaption('还没写过日记，没什么可导出的'); return; }
    if (el.deFrom) el.deFrom.value = keys[0];
    if (el.deTo) el.deTo.value = keys[keys.length - 1];
    paintDiaryExportHint();
    el.diaryExportOverlay.hidden = false;
  }
  function closeDiaryExportDialog() {
    if (el.diaryExportOverlay) el.diaryExportOverlay.hidden = true;
  }

  function doDiaryExport() {
    const from = el.deFrom ? el.deFrom.value : '';
    const to = el.deTo ? el.deTo.value : '';
    const keys = diaryKeysInRange(from, to);
    if (!keys.length) { setCaption('这个范围里没有日记'); return; }
    const title = (from || to)
      ? ('我的日记（' + (from || '最早') + ' ~ ' + (to || '今天') + '，共 ' + keys.length + ' 篇）')
      : ('我的日记（共 ' + keys.length + ' 篇）');
    const lines = [title, '导出于 ' + fmtTodoTime(Date.now()), ''];
    keys.forEach(function (k) {
      const d = new Date(k + 'T00:00:00');
      const wk = '日一二三四五六'[d.getDay()];
      const lu = diaryLunar(d);
      lines.push('══════════════════════════════════');
      lines.push(k + '（周' + wk + (lu ? ' · 农历' + lu : '') + '）');
      lines.push('══════════════════════════════════');
      lines.push(diary[k]);
      lines.push('');
    });
    const text = lines.join('\r\n');
    const name = '我的日记' + (from && to && (from !== keys[0] || to !== keys[keys.length - 1])
      ? ('-' + from + '_' + to) : '') + '.txt';

    if (!native || !native.diaryExport) {
      /* 没有主进程能力（在浏览器里打开）就退回下载 */
      try {
        const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = name;
        a.click();
        setTimeout(function () { URL.revokeObjectURL(a.href); }, 2000);
      } catch (e) { }
      closeDiaryExportDialog();
      return;
    }
    native.diaryExport(text, name).then(function (p) {
      closeDiaryExportDialog();
      if (p) setCaption('已导出 ' + keys.length + ' 篇到：<b>' + escapeHtml(p) + '</b>');
    }).catch(function () { closeDiaryExportDialog(); });
  }

  /* 输入框里的内容 → 存。
     autoSave=true（今天、而且还没写）：边写边存（防抖 500ms）+ 失焦立刻存；
     其它情况（点了「编辑」）：只有点「保存」才写盘，点「取消」或按 Esc 丢掉改动。 */
  function bindDiaryInput(ta, autoSave) {
    const key = ta.dataset.key;
    if (!autoSave) {
      ta.addEventListener('keydown', function (e) {
        if (e.key === 'Escape') { e.preventDefault(); cancelDiaryEdit(); }
      });
      return;
    }
    ta.addEventListener('input', function () {
      const v = ta.value;
      if (diarySaveTimer) clearTimeout(diarySaveTimer);
      diarySaveTimer = setTimeout(function () {
        diarySaveTimer = null;
        setDiary(key, v);
      }, 500);
    });
    ta.addEventListener('blur', function () {
      if (diarySaveTimer) { clearTimeout(diarySaveTimer); diarySaveTimer = null; }
      setDiary(key, ta.value);
    });
    ta.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') { e.preventDefault(); ta.blur(); }
    });
  }

  function cancelDiaryEdit() {
    diaryEditKey = '';
    renderDiary();
  }

  /* ------------------------------------------------------------ 补写某天
     场景：昨天忘了写。选个日期 → 那天在列表里亮出来（空卡片、直接可写），
     写完点「保存」；点「取消」它就从列表里消失（因为没内容）。 */
  function openDiaryBackfill() {
    if (!el.diaryBackfillOverlay) return;
    const y = new Date();
    y.setDate(y.getDate() - 1);
    if (el.dbDate) {
      el.dbDate.max = diaryKeyOf();          // 只能补写今天或以前
      el.dbDate.value = diaryKeyOf(y);       // 默认昨天（最常见的补写对象）
    }
    el.diaryBackfillOverlay.hidden = false;
  }
  function closeDiaryBackfill() {
    if (el.diaryBackfillOverlay) el.diaryBackfillOverlay.hidden = true;
  }
  function doDiaryBackfill() {
    const key = el.dbDate ? el.dbDate.value : '';
    closeDiaryBackfill();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(key)) { setCaption('先选一个日期'); return; }
    if (key > diaryKeyOf()) { setCaption('只能补写今天或以前的日子'); return; }
    diaryEditKey = key;
    renderDiary();
    const item = el.diaryList.querySelector('.diary-item[data-key="' + key + '"]');
    /* 只在日记列表内滚动定位。不能用 scrollIntoView：它会一路滚到 body，
       把整页（连标题栏）都推上去 —— 页面-fit 之后 body 多滚 1px 都是白动。 */
    if (item && el.diaryList) {
      try {
        const cs = (typeof contentScale === 'number' && contentScale > 0) ? contentScale : 1;
        const lr = el.diaryList.getBoundingClientRect();
        const ir = item.getBoundingClientRect();
        /* rect 是缩放后的视觉坐标，scrollTop 是布局坐标：差值要除回缩放比 */
        el.diaryList.scrollTop += (ir.top + ir.height / 2 - lr.top - lr.height / 2) / cs;
      } catch (e) { }
    }
    const ta = item ? item.querySelector('.diary-edit') : null;
    if (ta) { try { ta.focus(); } catch (e) { } }
    if (diary[key]) setCaption('这天已经写过，直接改就行');
  }

  function deleteDiaryDay(key) {
    const d = new Date(key + 'T00:00:00');
    const label = (d.getMonth() + 1) + '月' + d.getDate() + '日';
    if (!window.confirm('删掉 ' + label + ' 的日记？\n\n删了就找不回来了。')) return;
    setDiary(key, '');
    if (diaryEditKey === key) diaryEditKey = '';
    renderDiary();
    Sound.click();
    setCaption(label + '的日记已删除');
  }

  function loadUiPrefs() {    try {
      const raw = JSON.parse(localStorage.getItem(STORE_KEY.ui) || '{}');
      if (typeof raw.todoGrabFront === 'boolean') ui.todoGrabFront = raw.todoGrabFront;
      if (typeof raw.todoCatchUp === 'boolean') ui.todoCatchUp = raw.todoCatchUp;
      if (raw.tab === 'home' || raw.tab === 'todo' || raw.tab === 'diary' || raw.tab === 'settings') {
        ui.tab = raw.tab;
      }
    } catch (e) { }
  }

  function saveUiPrefs() {
    try { localStorage.setItem(STORE_KEY.ui, JSON.stringify(ui)); } catch (e) { }
  }

  function memoById(id) { return memos.filter(m => m.id === id)[0] || null; }
  function todoById(id) { return todos.filter(t => t.id === id)[0] || null; }

  /* 排序：未完成在前；有截止时间的排前面（截止早的/过期的最扎眼），无限期按新增倒序 */
  function sortedMemos() {
    return memos.slice().sort(function (a, b) {
      if (a.done !== b.done) return a.done ? 1 : -1;
      const ad = a.dueAt || 0, bd = b.dueAt || 0;
      if (!!ad !== !!bd) return ad ? -1 : 1;
      if (ad && bd) return ad - bd;
      return b.at - a.at;
    });
  }
  function sortedTodos() {
    return todos.slice().sort(function (a, b) {
      if (a.done !== b.done) return a.done ? 1 : -1;
      return (a.dueAt || Infinity) - (b.dueAt || Infinity);
    });
  }

  /* -------------------------------------------------------------- 渲染 */
  function renderMemos() {
    if (!el.memoList) return;
    const list = sortedMemos().filter(function (m) { return catMatch(m, 'memo'); });
    el.memoList.innerHTML = '';
    renderCatFilter('memo');         // 列表上方的分类筛选条
    renderMemoLateStat();            // 顶部那条延期统计跟着一起刷新
    /* 未完成的进主列表；已完成的进折叠栏 */
    const pendFrag = document.createDocumentFragment();
    const doneRows = [];
    let doneTotal = 0;
    list.forEach(function (m) {
      const row = document.createElement('div');
      row.className = 'memo-item' + (m.done ? ' done' : '');
      row.dataset.id = m.id;
      row.innerHTML =
        (isLinkedMemo(m.id) ? '<button class="item-chk locked" data-role="done" title="完成状态跟着「我的投稿」走：投出去 / 交了返修稿时它自己会完成">🔒</button>' : '<button class="item-chk" data-role="done" title="标记完成 / 取消"></button>') +
        '<div class="item-body">' +
          '<div class="item-text"></div>' +
          '<div class="item-meta"></div>' +
        '</div>' +
        '<div class="item-tools">' +
          (needLateReason(m)
            ? '<button data-role="why" class="why" title="这条逾期过、还没写原因，点一下补一句">补原因</button>'
            : '') +
          '<button data-role="edit" title="编辑">编辑</button>' +
          '<button data-role="del" class="del" title="删除">删除</button>' +
        '</div>';
      row.querySelector('.item-text').textContent = m.text;
      const meta = row.querySelector('.item-meta');
      if (m.dueAt) {
        const late = !m.done && m.dueAt < Date.now();
        meta.innerHTML = '⏰ 截止 <b></b> <span class="' + (late ? 'late' : '') + '"></span>';
        meta.querySelector('b').textContent = fmtTodoTime(m.dueAt);
        meta.querySelector('span').textContent = m.done ? '（已完成）' : fmtFromNow(m.dueAt);
      } else {
        meta.textContent = '记于 ' + fmtTodoTime(m.at);
      }
      /* 分类小标排在元信息最前面，然后是逾期 / 延期标 */
      const cm = catOf(m);
      if (cm) {
        const ct = document.createElement('span');
        ct.className = 'cat-tag';
        ct.innerHTML = '<i style="background:' + cm.color + '"></i>';
        ct.appendChild(document.createTextNode(cm.name));
        meta.insertBefore(ct, meta.firstChild);
      }
      appendLateTags(meta, m);
      if (m.done) { doneTotal++; doneRows.push([doneSortKey(m), row]); }
      else pendFrag.appendChild(row);
    });
    if (pendFrag.childNodes.length) {
      el.memoList.appendChild(pendFrag);
    } else {
      el.memoList.innerHTML = '<div class="empty-tip">' + (catFilter.memo
        ? '这个分类下还没有未完成的备忘。<br>点上面的「全部」看所有备忘。'
        : (doneTotal
          ? '未完成的都清空了 👌<br>已经完成的收在下面「已完成」那一条里。'
          : '还没有备忘。<br>点右上角「＋ 新增备忘」写第一条吧。')) + '</div>';
    }
    paintDoneBox('memo', doneRows, doneTotal);
  }

  /* tick 里用的轻量刷新：只改每行「⏰ 时间 / 还有多久」两处文本，**不重建整张列表**。
     以前 tick 每轮都 renderTodos() 整表重来 —— 鼠标正好停在「编辑」按钮上时，
     那一行 DOM 被换掉、:hover 高亮被重置，看着就像按钮一直在闪（用户报的）。
     逾期标签那种"真的变了"的情况由 sweepLate 记完账后整表重画，不走这里。 */
  function refreshTodoTimes() {
    if (!el.todoList) return;
    const rows = el.todoList.querySelectorAll('.todo-item');
    for (let i = 0; i < rows.length; i++) {
      const t = todoById(rows[i].dataset.id);
      if (!t) continue;
      const meta = rows[i].querySelector('.item-meta');
      if (!meta) continue;
      const b = meta.querySelector('b'), when = meta.querySelector('[data-role="when"]');
      if (b) b.textContent = fmtTodoTime(t.dueAt);
      if (when) {
        when.className = (!t.done && t.dueAt && t.dueAt < Date.now()) ? 'late' : '';
        when.textContent = t.done ? '（已完成）' : fmtFromNow(t.dueAt);
      }
    }
  }

  function renderTodos() {
    if (!el.todoList) return;
    const all = sortedTodos();
    /* 角标数的是「全部未完成」，不跟着分类筛选变（筛的只是看的范围） */
    const pending = all.filter(t => !t.done).length;
    if (el.todoBadge) {
      el.todoBadge.hidden = pending === 0;
      el.todoBadge.textContent = String(pending);
    }
    const list = all.filter(function (t) { return catMatch(t, 'todo'); });
    el.todoList.innerHTML = '';
    renderCatFilter('todo');         // 列表上方的分类筛选条
    /* 未完成的进主列表；已完成的进折叠栏 */
    const pendFrag = document.createDocumentFragment();
    const doneRows = [];
    let doneTotal = 0;
    list.forEach(function (t) {
      const late = !t.done && t.dueAt && t.dueAt < Date.now();
      const row = document.createElement('div');
      row.className = 'todo-item' + (t.done ? ' done' : '');
      row.dataset.id = t.id;
      row.innerHTML =
        '<button class="item-chk" data-role="done" title="标记完成 / 取消"></button>'+
        '<div class="item-body">' +
          '<div class="item-text"></div>' +
          '<div class="item-meta"></div>' +
        '</div>' +
        '<div class="item-tools">' +
          '<button data-role="edit" title="编辑">编辑</button>' +
          '<button data-role="del" class="del" title="删除">删除</button>' +
        '</div>';
      row.querySelector('.item-text').textContent = t.text;
      const meta = row.querySelector('.item-meta');
      meta.innerHTML = '⏰ <b></b> <span data-role="when" class="' + (late ? 'late' : '') + '"></span>';
      meta.querySelector('b').textContent = fmtTodoTime(t.dueAt);
      meta.querySelector('[data-role="when"]').textContent = t.done ? '（已完成）' : fmtFromNow(t.dueAt);
      /* 分类小标排在最前面 */
      const ct = catOf(t);
      if (ct) {
        const tag = document.createElement('span');
        tag.className = 'cat-tag';
        tag.innerHTML = '<i style="background:' + ct.color + '"></i>';
        tag.appendChild(document.createTextNode(ct.name));
        meta.insertBefore(tag, meta.firstChild);
      }
      /* 重复待办挂个小标签，一眼看出它是每期都来的 */
      if (t.repeat) {
        const badge = document.createElement('span');
        badge.className = 'rep-badge';
        badge.textContent = '🔁 ' + repeatLabel(t.repeat);
        badge.title = '重复待办：点一下前面的勾 = 完成这一期，会自动排下一期';
        meta.appendChild(badge);
      }
      appendLateTags(meta, t);
      if (t.done) { doneTotal++; doneRows.push([doneSortKey(t), row]); }
      else pendFrag.appendChild(row);
    });
    if (pendFrag.childNodes.length) {
      el.todoList.appendChild(pendFrag);
    } else {
      el.todoList.innerHTML = '<div class="empty-tip">' + (catFilter.todo
        ? '这个分类下还没有未完成的待办。<br>点上面的「全部」看所有待办。'
        : (doneTotal
          ? '未完成的都清空了 👌<br>已经完成的收在下面「已完成」那一条里。'
          : '还没有待办。<br>点右上角「＋ 新增待办」，设好日期和时间就行。')) + '</div>';
    }
    paintDoneBox('todo', doneRows, doneTotal);
  }

  /* ------------------------------------------------------------ 备忘弹层 */
  let editingMemoId = null;

  /* 备忘截止提醒的默认值 / 宽限（和待办一样：过期超过 12 小时不再打扰） */
  const DEFAULT_MEMO_REMIND_BEFORE = 24 * 3600 * 1000;   // 默认提前 1 天开始提醒
  const DEFAULT_MEMO_REMIND_EVERY = 24 * 3600 * 1000;    // 默认每 1 天提醒一次
  const MEMO_LATE_GRACE = 12 * 60 * 60 * 1000;

  /* 备忘的提醒点：截止前 remindBefore 开始，之后每 remindEvery 一次，最后一击落在截止时间。
     返回「下一次该提醒的时间」；0 = 不需要提醒了。 */
  function nextMemoRemind(m) {
    if (!m || m.done || !m.dueAt) return 0;
    const now = Date.now();
    const start = m.dueAt - (m.remindBefore || 0);
    if (now < start) return start;                       // 还没到开始点，先等着
    if (!(m.remindEvery > 0)) return start;              // 只提醒一次：已到/过了开始点就立即弹
    if (now >= m.dueAt) return m.dueAt;                  // 已经过了截止：立即弹一次「已过期」
    /* 从开始点往后找最近一个 >= now 的提醒点（不超过截止） */
    let t = start + Math.ceil((now - start) / m.remindEvery) * m.remindEvery;
    if (t > m.dueAt) t = m.dueAt;
    return t;
  }

  /* 弹完这一次后排下一次；已经错过的点（<= now）不补排，避免连弹。
     返回 true 表示数据有变动（调用方要存盘 + 重画）。 */
  function advanceMemoRemind(m) {
    if (!m || m.done || !m.dueAt) { if (m) m.remindAt = 0; return true; }
    if (!(m.remindEvery > 0)) { m.remindAt = 0; return true; }   // 只提醒一次的，弹完就停
    const now = Date.now();
    let next = m.remindAt + m.remindEvery;
    if (next > m.dueAt) next = m.dueAt;                  // 最后一击落在截止时间
    if (next <= now) { m.remindAt = 0; return true; }    // 已经错过就不补
    m.remindAt = next;
    return true;
  }

  /* 弹窗里「设截止时间」开关：联动日期/时间/提醒周期几行的显隐与提示 */
  function paintMemoDueUI(on) {
    if (!el.memoDueRow) return;
    el.memoDueRow.hidden = !on;
    el.memoRemindRow.hidden = !on;
    if (el.memoDueHint) {
      el.memoDueHint.textContent = on ? '截止前会按你选的周期提醒' : '无限期 · 不提醒';
    }
    if (!on && el.memoRemindBefore) el.memoRemindBefore.value = String(DEFAULT_MEMO_REMIND_BEFORE);
  }

  /* 同 openTodoModal：onDateKey 是「从日历某一天点进来的」，日期预填那一天，
     而且自动把「截止」开关打开（在日历上给某天加备忘，意思就是那天到期）。 */
  function openMemoModal(id, onDateKey) {
    editingMemoId = id || null;
    resetExtendAsk('memoExtRow', 'memoExtChk');     // 每次打开都收起上次留下的「记不记延期」提示
    const m = id ? memoById(id) : null;
    el.memoTitle.textContent = m ? '修改备忘' : '新增备忘';
    el.memoText.value = m ? m.text : '';
    /* 截止时间 + 提醒周期 */
    const hasDue = !!(m && m.dueAt) || (!m && !!onDateKey);
    if (el.memoDueOn) el.memoDueOn.checked = hasDue;
    const due = (m && m.dueAt) ? new Date(m.dueAt) : (function () {
      const d = new Date(Date.now() + 24 * 3600 * 1000);   // 默认「明天这个点」
      d.setSeconds(0, 0);
      const p = onDateKey ? String(onDateKey).split('-') : null;
      if (!m && p && p.length === 3) {
        const dd = new Date(+p[0], +p[1] - 1, +p[2], d.getHours(), d.getMinutes(), 0, 0);
        if (isFinite(dd.getTime())) return dd;
      }
      return d;
    })();
    if (el.memoDueDate) el.memoDueDate.value = localDateValue(due);
    if (el.memoDueTime) el.memoDueTime.value = localTimeValue(due);
    if (el.memoRemindBefore) el.memoRemindBefore.value = String((m && m.remindBefore) || DEFAULT_MEMO_REMIND_BEFORE);
    if (el.memoRemindEvery) el.memoRemindEvery.value = String((m && m.remindEvery) || DEFAULT_MEMO_REMIND_EVERY);
    fillCatSelect(el.memoCat, m ? m.cat : '');
    paintMemoDueUI(hasDue);
    /* 来自「我的投稿」的备忘：文字和截止时间锁住（跟着投稿走），
       提醒时间 / 分类 / 频次照旧可以改 —— 用户要的就是这个分寸。 */
    const linked = !!(editingMemoId && isLinkedMemo(editingMemoId));
    const lockTip = '这条来自「我的投稿」：日期跟着投稿的截止走，要改请到投稿里改；提醒时间/分类可以在这里改。';
    if (el.memoText) { el.memoText.readOnly = linked; el.memoText.title = linked ? lockTip : ''; }
    if (el.memoDueOn) { el.memoDueOn.disabled = linked; el.memoDueOn.title = linked ? lockTip : ''; }
    if (el.memoDueDate) { el.memoDueDate.disabled = linked; el.memoDueDate.title = linked ? lockTip : ''; }
    if (el.memoDueTime) { el.memoDueTime.disabled = linked; el.memoDueTime.title = linked ? lockTip : ''; }
    if (el.memoRemindBefore) el.memoRemindBefore.disabled = false;
    if (el.memoRemindEvery) el.memoRemindEvery.disabled = false;
    if (el.memoCat) el.memoCat.disabled = false;
    el.memoOverlay.hidden = false;
    setTimeout(function () { try { el.memoText.focus(); } catch (e) { } }, 50);
  }
  /* 这条备忘是不是「我的投稿」自动建的？（映射存在 kunkun.paperlinks.v1 里）
     是的话：文字和截止时间由投稿决定，备忘里不让改；提醒时间/分类/频次照旧可以改。 */
  function isLinkedMemo(id) {
    try {
      const raw = JSON.parse(localStorage.getItem('kunkun.paperlinks.v1') || '{}') || {};
      for (const k in raw) {
        if (raw[k] && raw[k].memoId === id) return true;
      }
    } catch (e) { }
    return false;
  }

  function closeMemoModal() { el.memoOverlay.hidden = true; editingMemoId = null; }

  function saveMemoModal() {
    const text = el.memoText.value.trim();
    if (!text) { try { el.memoText.focus(); } catch (e) { } return; }
    let dueAt = 0, remindBefore = 0, remindEvery = 0, remindAt = 0;
    const catPick = (el.memoCat && el.memoCat.value) || '';
    if (el.memoDueOn && el.memoDueOn.checked) {
      const dv = el.memoDueDate.value, tv = el.memoDueTime.value || '09:00';
      const parts = dv.split('-');
      if (parts.length !== 3) { try { el.memoDueDate.focus(); } catch (e) { } return; }
      const hm = tv.split(':');
      const due = new Date(+parts[0], +parts[1] - 1, +parts[2], +hm[0] || 0, +hm[1] || 0, 0, 0);
      dueAt = due.getTime();
      if (!isFinite(dueAt)) return;
      remindBefore = +el.memoRemindBefore.value || 0;
      remindEvery = +el.memoRemindEvery.value || 0;
      remindAt = nextMemoRemind({ dueAt: dueAt, remindBefore: remindBefore, remindEvery: remindEvery, done: false });
    }
    if (editingMemoId) {
      const m = memoById(editingMemoId);
      if (m) {
        const linked = isLinkedMemo(editingMemoId);
        /* 投稿来的备忘：截止由投稿决定，这里不碰 dueAt / text，只更新提醒设置和分类 */
        if (linked) {
          m.remindBefore = remindBefore;
          m.remindEvery = remindEvery;
          m.remindAt = m.done ? 0 : nextMemoRemind({ dueAt: m.dueAt, remindBefore: remindBefore, remindEvery: remindEvery, done: false });
          m.cat = catPick;
        } else {
        m.text = text.slice(0, 500);
        /* 往后挪截止时间 = 记一笔延期（改早、清空都不算，见 recordExtend）。
           lateOpen 复位保留着：那只是「这次逾期还没收尾」的标记，去重靠的是 lateDue。 */
        if (m.dueAt !== dueAt) {
          /* 往后挪要不要记这笔延期，交给弹窗里那个勾选框（默认勾上；原来是填错了就取消） */
          if (extendWanted('memoExtChk')) recordExtend(m, m.dueAt, dueAt);
          m.lateOpen = false;
          /* ⚠️ 「重新变回未完成」只能在真的改了截止时间时做。
             这一句以前写在这个 if 外面 —— 结果是「只改个分类 / 只改个文字」也会把
             「已完成」抹成未完成；备忘本来又过了截止，下一轮 tick 的逾期扫描就会
             凭空记一笔「逾期 1 次」、还会弹一次提醒（用户报的就是这个）。 */
          if (m.done) { m.done = false; m.doneAt = 0; }
        }
        m.dueAt = dueAt;
        m.remindBefore = remindBefore;
        m.remindEvery = remindEvery;
        /* 已完成的备忘不该因为改个分类又被排上提醒（完成时本来就把 remindAt 清零了） */
        m.remindAt = m.done ? 0 : remindAt;
        m.cat = catPick;
        }
      }
    } else {
      memos.unshift({
        id: newLocalId('m'),
        text: text.slice(0, 500),
        done: false, at: Date.now(),
        dueAt: dueAt,
        remindBefore: remindBefore,
        remindEvery: remindEvery,
        remindAt: remindAt,
        cat: catPick
      });
    }
    saveTodoStore();
    renderMemos();
    closeMemoModal();
    Sound.click();
    requestFit();
    if (dueAt) {
      const now = Date.now();
      if (dueAt >= now) setCaption('备忘已保存，截止前会按周期提醒你');
      else if ((now - dueAt) <= MEMO_LATE_GRACE) setCaption('备忘已保存（截止时间已过，马上会提醒你）');
      else setCaption('备忘已保存（截止时间已过很久，不再提醒）');
    } else {
      setCaption('备忘已保存');
    }
  }

  function deleteMemo(id) {    /* 投稿来的备忘：不许删 —— 删了会出现「投稿那边还盯着截止、备忘却没了」。
       要取消这条提醒，请到投稿里处理（改截止，或记上已投稿 / 提交返修稿）。 */
    if (isLinkedMemo(id)) {
      setCaption('这条来自「我的投稿」：要取消它请到投稿里处理（改截止，或记上已投稿 / 提交返修稿）');
      Sound.click();
      return;
    }
    const m = memoById(id);
    if (!m) return;
    if (!window.confirm('删除这条备忘？\n\n' + m.text)) return;
    memos = memos.filter(x => x.id !== id);
    saveTodoStore();
    renderMemos();
    requestFit();
  }

  /* ------------------------------------------------------------ 待办弹层 */
  let editingTodoId = null;

  /* 优先级三段按钮：把选中的那档标亮（.on 用的是和「宠物大小」同一套样式） */
  function paintTodoPrio(p) {
    const want = normPrio(p);
    if (!el.tdPrio) return;
    const btns = el.tdPrio.querySelectorAll('button');
    for (let i = 0; i < btns.length; i++) {
      btns[i].classList.toggle('on', btns[i].dataset.prio === want);
    }
  }
  function pickedTodoPrio() {
    if (!el.tdPrio) return 'mid';
    const on = el.tdPrio.querySelector('button.on');
    return normPrio(on && on.dataset.prio);
  }

  /* ---------------------------------------------------- 重复：弹窗里那几行 */
  /* 「每月几号」下拉：1~31 只填一次 */
  (function fillMonthDays() {
    const sel = $('#tdMonthDay');
    if (!sel) return;
    let html = '';
    for (let i = 1; i <= 31; i++) html += '<option value="' + i + '">' + i + ' 号</option>';
    sel.innerHTML = html;
  })();

  function paintRepeatUI(rep, dueDate) {
    const r = normRepeat(rep);
    const kind = r ? r.kind : 'none';
    if (el.tdRepeat) el.tdRepeat.value = kind;
    if (el.tdWeekRow) el.tdWeekRow.hidden = kind !== 'weekly';
    if (el.tdMonthRow) el.tdMonthRow.hidden = kind !== 'monthly';
    if (el.tdEveryRow) el.tdEveryRow.hidden = kind !== 'every';
    if (el.tdEveryDays) el.tdEveryDays.value = String((r && r.kind === 'every') ? r.days : 30);
    /* 每周：默认勾上「当前选的那天是周几」，用户再自己加减 */
    const days = (r && r.kind === 'weekly') ? r.days.slice() : [isoDow(dueDate || new Date())];
    if (el.tdWeekDays) {
      const btns = el.tdWeekDays.querySelectorAll('button[data-dow]');
      for (let i = 0; i < btns.length; i++) {
        btns[i].classList.toggle('on', days.indexOf(+btns[i].dataset.dow) >= 0);
      }
    }
    /* 每月：默认「按几号 + 当前这天」 */
    const mode = (r && r.kind === 'monthly' && r.mode === 'last') ? 'last' : 'day';
    if (el.tdMonthMode) {
      const mb = el.tdMonthMode.querySelectorAll('button[data-mode]');
      for (let i = 0; i < mb.length; i++) {
        mb[i].classList.toggle('on', mb[i].dataset.mode === mode);
      }
    }
    if (el.tdMonthDay) {
      const d = (r && r.kind === 'monthly' && r.mode === 'day')
        ? r.day : (dueDate ? dueDate.getDate() : new Date().getDate());
      el.tdMonthDay.value = String(Math.min(31, Math.max(1, d)));
      el.tdMonthDay.hidden = (mode === 'last');
    }
    updateRepeatHint(dueDate);
  }

  /* 「每隔几天」那个输入框现在是多少天（1~365，空着或乱填就按 30 天算） */
  function everyDaysVal() {
    const n = Math.round(+(el.tdEveryDays && el.tdEveryDays.value));
    if (!isFinite(n) || n < 1) return 30;
    return Math.min(365, n);
  }

  /* 那一行右边的小提示：把「会怎么重复」用人话写出来（选每年时尤其有用） */
  function updateRepeatHint(dueDate) {
    if (!el.tdRepeatHint) return;
    const kind = el.tdRepeat ? el.tdRepeat.value : 'none';
    if (kind === 'none') { el.tdRepeatHint.textContent = ''; return; }
    if (kind === 'daily') { el.tdRepeatHint.textContent = '每天都提醒'; return; }
    if (kind === 'every') {
      /* 把「下一次是哪天」直接算出来给用户看 —— 光写「每隔 30 天」看不出会落在哪天。
         ⚠️ 时间要用弹窗里那个「时间」框里的时刻：pickedDueDate() 只给日期（00:00），
         光用它会让提示写成「下一次：… 00:00」，和真正会提醒的时间对不上。 */
      const n = everyDaysVal();
      const d = dueDate || pickedDueDate();
      const tv = String((el.tdTime && el.tdTime.value) || '').split(':');
      const hh = +tv[0], mm = +tv[1];
      const from = new Date(d.getFullYear(), d.getMonth(), d.getDate(),
        isFinite(hh) ? hh : 0, isFinite(mm) ? mm : 0, 0, 0).getTime();
      const next = nextOccurrence(from, { kind: 'every', days: n }, 0);
      el.tdRepeatHint.textContent = '每隔 ' + n + ' 天' + (next ? '（下一次：' + fmtTodoTime(next) + '）' : '');
      return;
    }
    if (kind === 'weekly') {
      const on = [];
      if (el.tdWeekDays) {
        const btns = el.tdWeekDays.querySelectorAll('button[data-dow]');
        for (let i = 0; i < btns.length; i++) if (btns[i].classList.contains('on')) on.push(+btns[i].dataset.dow);
      }
      el.tdRepeatHint.textContent = on.length
        ? ('每周' + on.sort(function (a, b) { return a - b; }).map(function (d) { return DOW_LABEL[d]; }).join('、'))
        : '选星期几';
      return;
    }
    if (kind === 'monthly') {
      const lastBtn = el.tdMonthMode ? el.tdMonthMode.querySelector('button[data-mode="last"]') : null;
      el.tdRepeatHint.textContent = (lastBtn && lastBtn.classList.contains('on'))
        ? '每月最后一天' : ('每月 ' + (el.tdMonthDay ? el.tdMonthDay.value : 1) + ' 号（短月跳过）');
      return;
    }
    if (kind === 'yearly') {
      const parts = (el.tdDate && el.tdDate.value || '').split('-');
      el.tdRepeatHint.textContent = parts.length === 3
        ? ('每年 ' + (+parts[1]) + ' 月 ' + (+parts[2]) + ' 日') : '每年同月同日';
    }
  }

  function pickedRepeatUI() {
    const kind = el.tdRepeat ? el.tdRepeat.value : 'none';
    if (kind === 'none') return null;
    if (kind === 'daily') return { kind: 'daily' };
    if (kind === 'every') return { kind: 'every', days: everyDaysVal() };
    if (kind === 'weekly') {
      const on = [];
      if (el.tdWeekDays) {
        const btns = el.tdWeekDays.querySelectorAll('button[data-dow]');
        for (let i = 0; i < btns.length; i++) if (btns[i].classList.contains('on')) on.push(+btns[i].dataset.dow);
      }
      if (!on.length) return { kind: 'weekly', days: [isoDow(new Date())] };
      return { kind: 'weekly', days: on };
    }
    if (kind === 'monthly') {
      const lastBtn = el.tdMonthMode ? el.tdMonthMode.querySelector('button[data-mode="last"]') : null;
      if (lastBtn && lastBtn.classList.contains('on')) return { kind: 'monthly', mode: 'last' };
      return { kind: 'monthly', mode: 'day', day: el.tdMonthDay ? (+el.tdMonthDay.value || 1) : 1 };
    }
    if (kind === 'yearly') {
      const parts = (el.tdDate.value || '').split('-');
      if (parts.length === 3) return { kind: 'yearly', mon: +parts[1], day: +parts[2] };
      const now = new Date();
      return { kind: 'yearly', mon: now.getMonth() + 1, day: now.getDate() };
    }
    return null;
  }

  /* id 有值 = 改某条；onDateKey（YYYY-MM-DD）= 新增时把日期预填成那一天。
     日历上点某天 → 当天清单右上角 ＋ → 走的就是这里：同一个弹窗、同一条保存路径，
     存完照常推回日历同步，不另做一套表单。 */
  function openTodoModal(id, onDateKey) {
    editingTodoId = id || null;
    resetExtendAsk('todoExtRow', 'todoExtChk');     // 同上：打开就收起，别留着上一条的提示
    const t = id ? todoById(id) : null;
    el.tdTitle.textContent = t ? '修改待办' : '新增待办';
    el.tdText.value = t ? t.text : '';
    paintTodoPrio(t ? t.prio : 'mid');
    const due = (t && t.dueAt) ? new Date(t.dueAt) : (function () {
      const d = new Date(Date.now() + 60 * 60 * 1000);   // 默认「一小时后」
      d.setSeconds(0, 0);
      /* 从日历点进来：只把日期换成那一天，时刻沿用默认（不改「正常新增」的手感） */
      const p = onDateKey ? String(onDateKey).split('-') : null;
      if (!t && p && p.length === 3) {
        const dd = new Date(+p[0], +p[1] - 1, +p[2], d.getHours(), d.getMinutes(), 0, 0);
        if (isFinite(dd.getTime())) return dd;
      }
      return d;
    })();
    el.tdDate.value = localDateValue(due);
    el.tdTime.value = localTimeValue(due);
    fillCatSelect(el.todoCat, t ? t.cat : '');
    paintRepeatUI(t ? t.repeat : null, due);
    el.todoOverlay.hidden = false;
    setTimeout(function () { try { el.tdText.focus(); } catch (e) { } }, 50);
  }
  function closeTodoModal() { el.todoOverlay.hidden = true; editingTodoId = null; }

  /* 弹窗里当前选的日期（重复那几行要用它算默认值） */
  function pickedDueDate() {
    const dv = el.tdDate && el.tdDate.value || '';
    const parts = dv.split('-');
    if (parts.length === 3) {
      const d = new Date(+parts[0], +parts[1] - 1, +parts[2]);
      if (isFinite(d.getTime())) return d;
    }
    return new Date();
  }

  /* 快捷档位：几分钟后 / 今天 18:00 / 明天 9:00 */
  function applyTodoQuick(btn) {
    const mins = btn.dataset.min;
    const at = btn.dataset.at;
    let d = new Date();
    if (mins) {
      d = new Date(Date.now() + (+mins) * 60000);
    } else if (at === 'today-1800') {
      d.setHours(18, 0, 0, 0);
      if (d.getTime() < Date.now()) d.setTime(Date.now() + 60000);
    } else if (at === 'tomorrow-0900') {
      d.setDate(d.getDate() + 1);
      d.setHours(9, 0, 0, 0);
    }
    d.setSeconds(0, 0);
    el.tdDate.value = localDateValue(d);
    el.tdTime.value = localTimeValue(d);
    /* ⚠️ 程序化改值不会触发 input/change，而「⏱ 记 1 次延期」那一行就是靠这两个事件刷新的
       （见 bindExtendAsk）——不补这一步，用快捷档位把「今天 12:00」改成「明天 9:00」
       会被当成"往后拖"记一笔延期，用户连取消的机会都没有。 */
    try {
      el.tdDate.dispatchEvent(new Event('input', { bubbles: true }));
      el.tdDate.dispatchEvent(new Event('change', { bubbles: true }));
      el.tdTime.dispatchEvent(new Event('input', { bubbles: true }));
      el.tdTime.dispatchEvent(new Event('change', { bubbles: true }));
    } catch (e) { }
  }

  function saveTodoModal() {
    const text = el.tdText.value.trim();
    if (!text) { try { el.tdText.focus(); } catch (e) { } return; }
    const dv = el.tdDate.value, tv = el.tdTime.value || '09:00';
    const parts = dv.split('-');
    if (parts.length !== 3) { try { el.tdDate.focus(); } catch (e) { } return; }
    const hm = tv.split(':');
    const due = new Date(+parts[0], +parts[1] - 1, +parts[2], +hm[0] || 0, +hm[1] || 0, 0, 0);
    const dueAt = due.getTime();
    if (!isFinite(dueAt)) return;
    const prio = pickedTodoPrio();
    const repeat = pickedRepeatUI();
    const catPick = (el.todoCat && el.todoCat.value) || '';

    if (editingTodoId) {
      const t = todoById(editingTodoId);
      if (t) {
        t.text = text.slice(0, 60);
        /* 往后挪截止时间 = 记一笔延期。重复待办的「勾完自动排下一期」不走这里
           （走 markTodoDone 直接改 dueAt），所以自动排期永远不会被算成延期。 */
        if (t.dueAt !== dueAt) {
          /* 同备忘：往后挪要不要记这笔延期，看弹窗里的勾选框 */
          if (extendWanted('todoExtChk')) recordExtend(t, t.dueAt, dueAt);
          t.lateOpen = false;
          /* ⚠️ 「重新变回未完成」只能在真的改了截止时间时做（和备忘那边同一个口径）。
             这一句以前在 if 外面 —— 于是「只改个分类 / 只改个文字」也会把已完成点回未完成，
             而它本来就过了截止时间，下一轮扫描就会凭空记一笔逾期、还弹一次提醒。 */
          if (t.done) { t.done = false; t.doneAt = 0; }
        }
        t.dueAt = dueAt;
        t.prio = prio;
        t.repeat = repeat;
        t.cat = catPick;
        /* 改了时间就把「下次提醒」重置到新时间；已完成的回来时不该又被排上提醒 */
        t.remindAt = t.done ? 0 : dueAt;
      }
    } else {
      todos.unshift({
        id: newLocalId('t'),
        text: text.slice(0, 60),
        done: false, at: Date.now(),
        dueAt: dueAt,
        remindAt: dueAt,          // 到点就提醒（过期的会在很短时间内被 tick 抓到）
        prio: prio,
        repeat: repeat,
        notify: true,
        cat: catPick
      });
    }
    saveTodoStore();
    renderTodos();
    closeTodoModal();
    Sound.click();
    requestFit();
    const late = dueAt < Date.now();
    const repTxt = repeat ? ('，' + repeatLabel(repeat)) : '';
    setCaption(late ? ('待办已保存（时间已过，马上会提醒你）' + repTxt)
      : ('待办已保存' + repTxt + '，到点会提醒你'));
  }

  function deleteTodo(id) {
    const t = todoById(id);
    if (!t) return;
    if (!window.confirm('删除这条待办？\n\n' + t.text)) return;
    todos = todos.filter(x => x.id !== id);
    saveTodoStore();
    renderTodos();
    requestFit();
  }

  /* 勾完成。⚠️ 重复待办走的是另一条路：不是「变灰」，而是**排下一期**
     （用户定的规矩：没完成就一直挂着，完成后才排下一期）。
     返回 true 表示这是一条重复待办、已经排到下一期了。 */
  function markTodoDone(id) {
    const t = todoById(id);
    if (!t) return false;
    if (t.repeat) {
      /* 排下一期之前先把这一期结掉：已经过了这一期的截止时间 = 确实错过了一次。
         （同一期限只记一次，到点那会儿 tick 很可能已经记过了，这里不会重复。） */
      if (t.dueAt && Date.now() > t.dueAt) recordLate(t, '');
      const next = nextOccurrence(t.dueAt || Date.now(), t.repeat, Date.now() + 60000);
      if (!next) return false;
      t.dueAt = next;
      t.remindAt = next;
      t.done = false;
      t.doneAt = 0;
      t.lateOpen = false;          // 这一期收尾，新的一期重新算
      saveTodoStore();
      renderTodos();
      Sound.confirm();
      setCaption('这一期完成，下次提醒：<b>' + fmtTodoTime(next) + '</b>');
      return true;
    }
    t.done = true;
    t.doneAt = Date.now();
    t.remindAt = 0;                              // 完成了就别再提醒
    /* 完成得比截止晚 = 这次确实错过了，记一笔逾期（到点那会儿记过就不会重复） */
    if (t.dueAt && t.doneAt > t.dueAt) recordLate(t, '');
    saveTodoStore();
    renderTodos();
    requestFit();
    Sound.click();
    setCaption('待办已完成：<b>' + escapeHtml(t.text) + '</b>');
    return true;
  }

  function toggleTodoDone(id) {
    const t = todoById(id);
    if (!t) return;
    /* 重复待办没有「取消完成」这一说：它一完成就已经排到下一期了 */
    if (t.repeat) { markTodoDone(id); return; }
    if (!t.done) { markTodoDone(id); return; }
    t.done = false;
    t.doneAt = 0;
    if (t.dueAt && t.dueAt < Date.now()) t.remindAt = Date.now() + 60000;
    else t.remindAt = t.dueAt;
    saveTodoStore();
    renderTodos();
    Sound.click();
  }

  /* -------------------------------------------------------- 待办到点调度 */
  /* 每轮 tick 调一次：到点的弹提醒；程序重开时错过的补一次。
     过期很久的不再打扰（超过 12 小时只标记为过期，不弹），避免半夜开机炸一屏。 */
  const TODO_LATE_GRACE = 12 * 60 * 60 * 1000;

  function checkTodoDue() {
    if (rt.alertId) return;                      // 已有提醒在进行
    const now = Date.now();
    /* ① 「逐条看」排下的队先走：一条条弹，不合并 */
    while (todoSeqQueue.length) {
      const id = todoSeqQueue[0];
      const t = todos.filter(function (x) { return x.id === id; })[0];
      if (!t || t.done || !t.remindAt || t.remindAt > now) { todoSeqQueue.shift(); continue; }
      const late = !!(t.dueAt && t.dueAt < now - LATE_GRACE_MS);
      if (late && (now - t.dueAt) > TODO_LATE_GRACE) {
        t.remindAt = 0; todoSeqQueue.shift(); saveTodoStore(); renderTodos(); continue;
      }
      fireTodo(t, late);
      return;
    }
    /* ② 收集所有到点的（超过 12 小时宽限期的自动清掉，只留在列表里标过期） */
    const live = pendingTodoAlerts();
    if (!live.length) return;
    /* ③ 两条以上就合并成一条弹窗，省得连点好几次 */
    if (live.length >= 2) { fireTodoMulti(live); return; }
    const t = live[0];
    fireTodo(t, !!(t.dueAt && t.dueAt < now - LATE_GRACE_MS));
  }

  /* ------------------------------------------------------- 备忘截止调度 */
  /* 每轮 tick 调一次：到提醒点的备忘弹提醒，一次只弹一条。
     和待办各自独立 —— 备忘的提醒是「截止前的周期提醒」，不跟待办合并。 */
  function checkMemoDue() {
    if (rt.alertId) return;                      // 已有提醒在进行
    const now = Date.now();
    let changed = false;
    for (let i = 0; i < memos.length; i++) {
      const m = memos[i];
      if (m.done || !m.dueAt || !m.remindAt) continue;
      if (m.remindAt > now) continue;
      /* 过期太久（超过 12 小时）就不再弹，只留在列表里标过期 */
      if ((now - m.dueAt) > MEMO_LATE_GRACE) { m.remindAt = 0; changed = true; continue; }
      const late = m.dueAt < now - LATE_GRACE_MS;
      fireMemoAlert(m, late);
      if (advanceMemoRemind(m)) changed = true;
      break;                                     // 一次只弹一条，其余下一轮再说
    }
    if (changed) { saveTodoStore(); renderMemos(); }
  }

  /* 启动时补提醒：程序没开的时候错过的那些（用户可在设置里关掉） */
  function catchUpTodos() {
    if (!ui.todoCatchUp) return;
    const now = Date.now();
    let changed = false;
    todos.forEach(function (t) {
      if (t.done || !t.dueAt) return;
      if (t.dueAt > now) return;                 // 还没到点
      if (!t.remindAt) t.remindAt = t.dueAt;     // 上次因为超期被清掉了，这里恢复一次
      if ((now - t.dueAt) <= TODO_LATE_GRACE) t.remindAt = Math.min(t.remindAt || t.dueAt, now);
      changed = true;
    });
    if (changed) { saveTodoStore(); setTimeout(checkTodoDue, 1200); }
  }

  /* ------------------------------------------------------------ 标签页 */
  const TAB_PAGES = {
    home: '#app', todo: '#pageTodo', diary: '#pageDiary',
    arxiv: '#pageArxiv', settings: '#pageSettings'
  };

  function openTab(name) {
    if (!TAB_PAGES[name]) name = 'home';
    // display:none 会取消并重建 CSS Animation；切页后重新接管当前对象。
    decorAnimations = null;
    ui.tab = name;
    Object.keys(TAB_PAGES).forEach(function (key) {
      const node = $(TAB_PAGES[key]);
      if (node) node.hidden = (key !== name);
      /* 标签高亮也按同一张表来（以前这里写死了三个页签，加页面就会漏） */
      const btn = document.getElementById('tab' + key.charAt(0).toUpperCase() + key.slice(1));
      if (btn) btn.classList.toggle('on', key === name);
    });
    if (name !== 'home') { renderMemos(); renderTodos(); }
    /* 进科研动态页：拉一次最新列表（顺手把标签上的未读红点刷新） */
    if (name === 'arxiv' && ARXIVUI) ARXIVUI.open();
    /* 同一页的第二块：我的投稿（论文投稿时间与状态监控） */
    if (name === 'arxiv' && window.PAPERS) window.PAPERS.open();
    if (name === 'diary') {
      renderDiary();
      updateDiaryQuote();          // 每次进日记页换一句古诗词
      /* 打开日记页时滚回顶部：今天那篇在最上面 */
      if (el.diaryList) el.diaryList.scrollTop = 0;
    }
    saveUiPrefs();
    /* 切页后内容高度变了（待办页更高），重新按当前页排版 */
    requestAnimationFrame(function () { fitApp(); });
  }

  /* ------------------------------------------------------------ 设置项 */
  function bindSettings() {
    if (el.chkAutoLaunch) {
      /* 初始值以主进程为准（注册表才是真源，localStorage 只当缓存） */
      if (native && native.getAutoLaunch) {
        native.getAutoLaunch().then(function (on) {
          el.chkAutoLaunch.checked = !!on;
        }).catch(function () { });
      }
      el.chkAutoLaunch.addEventListener('change', function (e) {
        const want = e.target.checked;
        if (!native || !native.setAutoLaunch) { e.target.checked = false; return; }
        native.setAutoLaunch(want).then(function (real) {
          /* 以主进程实际写入的结果为准回填，避免「显示勾上了其实没写进去」 */
          e.target.checked = !!real;
          if (real) {
            setCaption('已开启开机自动启动（开机后只留托盘，不弹主界面）');
          } else if (want) {
            /* 勾了却没生效：多半是被系统或电脑管家拦了，得说清楚去哪儿看 */
            setCaption('没能开启：开机启动项写不进去，可能被系统或电脑管家（联想/华为）拦住了'
              + ' —— 可以到「任务管理器 → 启动应用」里看看这项是不是被禁用了');
          } else {
            setCaption('已关闭开机自动启动');
          }
        }).catch(function () { e.target.checked = !want; });
      });
    }

    if (el.chkAutoLaunchTodo) {
      el.chkAutoLaunchTodo.checked = ui.todoGrabFront;
      el.chkAutoLaunchTodo.addEventListener('change', function (e) {
        ui.todoGrabFront = e.target.checked;
        saveUiPrefs();
      });
    }

    if (el.chkTodoCatchUp) {
      el.chkTodoCatchUp.checked = ui.todoCatchUp;
      el.chkTodoCatchUp.addEventListener('change', function (e) {
        ui.todoCatchUp = e.target.checked;
        saveUiPrefs();
      });
    }

    if (el.btnOpenDataDir && native && native.openDataDir) {
      el.btnOpenDataDir.addEventListener('click', function () { native.openDataDir(); });
    } else if (el.btnOpenDataDir) {
      el.btnOpenDataDir.hidden = true;
    }

    /* 皮肤文件夹：按钮点开它（文件夹自己就弹出来了，不用再给一句提示）；
       顺手把真实路径填进说明和下拉框提示，省得用户猜「skins/ 到底在哪」 */
    if (el.btnOpenSkinsDir && native && native.openSkinsDir) {
      el.btnOpenSkinsDir.addEventListener('click', function () {
        native.openSkinsDir().then(function (dir) {
          /* 正常打开文件夹本身就是反馈；只有打不开才需要说一句 */
          if (!dir) setCaption('皮肤文件夹打不开，可以在安装目录里手动找 skins 文件夹');
        }).catch(function () {
          setCaption('皮肤文件夹打不开，可以在安装目录里手动找 skins 文件夹');
        });
      });
    } else if (el.btnOpenSkinsDir) {
      el.btnOpenSkinsDir.hidden = true;
    }
    if (native && native.skinsDir) {
      native.skinsDir().then(function (dir) {
        if (!dir) return;
        if (el.skinsDirPath) el.skinsDirPath.textContent = dir;
        if (el.skinSel) {
          el.skinSel.title = '自定义皮肤放进这个文件夹（每个皮肤一个子文件夹）：\n' + dir +
            '\n软件更新不会删掉它；' + '文件夹里的 README.md 有做法说明';
        }
      }).catch(function () { });
    }

    /* 日记字号：A−／A+ 就在日记页右上角 */
    if (el.dfMinus) el.dfMinus.addEventListener('click', function () { stepDiaryFont(-1); });
    if (el.dfPlus) el.dfPlus.addEventListener('click', function () { stepDiaryFont(1); });

    /* 关于那行：版本 + 版权 + 许可一句话 + 数据都在本机。
       ⚠️ 版权信息只在这里和 LICENSE / 安装向导里出现，发版说明里不提。 */
    if (el.setAbout) {
      el.setAbout.innerHTML = '别感冒提醒器 ' + (APP_VER_DISP || 'v?') + ' · © 2026 goafan（goafan@163.com）<br>' +
        '个人免费使用，<b>禁止商业用途</b>（PolyForm Noncommercial 1.0.0，商业授权请联系上面邮箱）。' +
        '数据全部存在本机，只有「检查更新」会访问 GitHub。';
    }
  }

  /* ------------------------------------------------------------ 设置页左侧导航
     整张设置卡在内部滚动：点导航项滑到对应分节；
     反过来滚卡片时也高亮当前所在的那块（scroll-spy）。 */
  function bindSettingsNav() {
    if (!el.setNav || !el.setCard) return;
    const items = Array.prototype.slice.call(el.setNav.querySelectorAll('[data-target]'));
    const secs = items.map(function (b) { return document.getElementById(b.dataset.target); });

    function highlight(idx) {
      items.forEach(function (b, i) { b.classList.toggle('on', i === idx); });
    }

    /* 把目标分节滚到卡片顶部。
       坑：卡片在 #view 里被 transform:scale() 缩放过，getBoundingClientRect()
       给的是缩放后的视觉坐标，而 scrollTop / scrollTo 用的是布局坐标 ——
       差值必须除以 contentScale，否则缩放比不是 1 的屏上会滚偏。 */
    function goTo(sec, smooth) {
      const cr = el.setCard.getBoundingClientRect();
      const r = sec.getBoundingClientRect();
      const top = el.setCard.scrollTop + (r.top - cr.top) / (contentScale || 1) - 6;
      el.setCard.scrollTo({ top: Math.max(0, top), behavior: smooth ? 'smooth' : 'auto' });
    }

    /* 谁在顶部就算谁「当前所在」。
       注意最后几节可能永远够不到顶部（内容不够长、已经滚到底了），
       所以到底了就一律高亮最后一项 —— 否则点最后一节导航，高亮会停在上面某一节。 */
    function spyNow() {
      const c = el.setCard;
      if (c.scrollTop + c.clientHeight >= c.scrollHeight - 4) {
        highlight(items.length - 1);
        return;
      }
      const cr = c.getBoundingClientRect();
      let idx = 0;
      for (let i = 0; i < secs.length; i++) {
        if (!secs[i]) continue;
        if (secs[i].getBoundingClientRect().top - cr.top <= 14) idx = i;
      }
      highlight(idx);
    }

    /* 点导航后进入「接管」状态：平滑滚动全程由这次点击独占高亮，
       scroll 事件一律不参与 scroll-spy。否则滚到一半时 spyNow() 会把高亮
       抢到途中经过的那一节，看上去就是高亮在导航栏里乱闪（实测踩到过）。
       滚停之后（连续 140ms 没有 scroll 事件）再交还给 scroll-spy。

       另外记住「刚点的是哪一项」（navPinned）：内容不够长、目标分节根本滚不到
       顶部时，scroll-spy 只能按位置猜（滚到底就一律算成最后一节），会出现
       「点『软件更新』却亮『一键摸鱼』」。这时以用户点的为准。
       用户自己滚（滚轮 / 触摸 / 拖滚动条）就清掉 navPinned，恢复按位置高亮。 */
    let navLocked = false;
    let navPinned = null;
    let quietTimer = null;

    function endNavLock() {
      navLocked = false;
      quietTimer = null;
      if (navPinned === null) spyNow(); else highlight(navPinned);
    }

    items.forEach(function (btn, i) {
      btn.addEventListener('click', function () {
        if (!secs[i]) return;
        navLocked = true;
        navPinned = i;
        if (quietTimer) clearTimeout(quietTimer);
        highlight(i);
        goTo(secs[i], true);
        /* 兜底：点的就是当前位置、压根没产生 scroll 事件时也要解锁。
           真产生了 scroll 事件的话，这个定时器会被下面的静默检测顶掉。 */
        quietTimer = setTimeout(endNavLock, 700);
      });
    });

    /* 滚轮 / 触摸 = 用户自己在滚，不再坚持「点哪亮哪」 */
    ['wheel', 'touchstart'].forEach(function (ev) {
      el.setCard.addEventListener(ev, function () { navPinned = null; }, { passive: true });
    });

    let spyTimer = null;
    el.setCard.addEventListener('scroll', function () {
      if (navLocked) {
        /* 还在平滑滚动：不断把「滚停」判定往后推 */
        if (quietTimer) clearTimeout(quietTimer);
        quietTimer = setTimeout(endNavLock, 140);
        return;
      }
      /* 锁外发生的滚动都是用户自己滚的（比如拖滚动条），交还给 scroll-spy */
      navPinned = null;
      if (spyTimer) return;
      spyTimer = setTimeout(function () { spyTimer = null; spyNow(); }, 60);
    });

    spyNow();
  }

  /* ------------------------------------------------------------ 软件更新
     主进程负责查/下/装，这里只负责把状态画出来。
     策略是「只提示」：查到新版不会自动下，下完也不会自动装，都要用户点。 */
  const UPD_TEXT = {
    unsupported: { txt: '此版本无更新器', cls: '' },
    idle: { txt: '还没检查过', cls: '' },
    checking: { txt: '正在检查…', cls: '' },
    none: { txt: '已是最新版本', cls: 'ok' },
    available: { txt: '发现新版本', cls: 'warn' },
    downloading: { txt: '正在下载…', cls: 'warn' },
    downloaded: { txt: '已下载完成', cls: 'ok' },
    error: { txt: '检查失败', cls: 'err' }
  };

  const UPD_DEFAULT_DESC = '有新版本时会在这里告诉你，但不会自动下载、更不会自动安装 —— 下载和安装都要你点一下。';

  function renderUpdate(s) {
    if (!s) return;

    if (el.updCur) el.updCur.textContent = 'v' + String(s.currentVersion || '').replace(/\.0$/, '');
    if (el.chkUpdAuto) el.chkUpdAuto.checked = !!s.autoCheck;

    /* 更新源三选一的选中态（auto / github / gitee）。
       检查过程中固定源连不上时，主进程的报错里已经带了指引，这里不重复说。 */
    if (el.updSrcBox) {
      const mode = (s.sourceMode === 'github' || s.sourceMode === 'gitee') ? s.sourceMode : 'auto';
      Array.prototype.forEach.call(el.updSrcBox.querySelectorAll('.upd-src'), function (b) {
        b.classList.toggle('on', b.getAttribute('data-src') === mode);
      });
    }
    if (el.updSrcDesc) {
      const mode = (s.sourceMode === 'github' || s.sourceMode === 'gitee') ? s.sourceMode : 'auto';
      el.updSrcDesc.textContent = mode === 'auto'
        ? '自动：每次检查前先给两个源测速，走最快能用的那个（推荐）。GitHub 支持「只下变化部分」的差分更新，小版本往往只下几 MB；Gitee 没有差分、只能整包下载，但国内直连更稳。'
        : (mode === 'github'
          ? '固定用 GitHub：有差分更新（小版本只下几 MB）。GitHub 连不上时更新会失败 —— 到时候可以换回「自动」。'
          : '固定用 Gitee：国内直连最稳，但没有差分、整包下载比 GitHub 大得多（增量更新照常可用）。连不上时更新会失败 —— 可以换回「自动」。');
    }

    const meta = (s.state === 'unsupported' && s.devMode)
      ? { txt: '开发模式', cls: '' }
      : (UPD_TEXT[s.state] || { txt: s.state, cls: '' });
    /* 版本号显示：内部是 4.0.0（打包工具要求 x.y.z），界面上显示成 4.0 */
    const verText = function (v) { return String(v == null ? '' : v).replace(/\.0$/, ''); };
    const withVer = (s.state === 'available' || s.state === 'downloading' || s.state === 'downloaded');
    if (el.updState) {
      el.updState.textContent = meta.txt + (withVer && s.available ? ' v' + verText(s.available) : '');
      el.updState.className = 'upd-state' + (meta.cls ? ' ' + meta.cls : '');
    }

    /* 用了哪个更新源（GitHub / Gitee 镜像）。两个源都连不上时把探测结果说清楚 */
    if (el.updSrc) {
      if (s.sourceLabel) {
        el.updSrc.textContent = '· 更新源：' + s.sourceLabel;
        el.updSrc.title = (s.sourceTried || []).map(function (t) {
          return t.label + ' ' + (t.ok ? t.ms + 'ms' : '不通');
        }).join('\n');
      } else if (s.state === 'error' && (s.sourceTried || []).length) {
        el.updSrc.textContent = '· ' + s.sourceTried.map(function (t) { return t.label + ' 不通'; }).join('，');
      } else {
        el.updSrc.textContent = '';
        el.updSrc.title = '';
      }
    }

    /* 进度条只在下载中 / 下载完成时出现 */
    const showBar = (s.state === 'downloading' || s.state === 'downloaded');
    if (el.updBar) {
      el.updBar.hidden = !showBar;
      if (el.updFill) el.updFill.style.width = (s.state === 'downloaded' ? 100 : (s.percent || 0)) + '%';
    }

    if (el.btnUpdCheck) {
      el.btnUpdCheck.hidden = !s.supported;
      el.btnUpdCheck.disabled = (s.state === 'checking' || s.state === 'downloading');
      el.btnUpdCheck.textContent = (s.state === 'checking') ? '⏳ 检查中…' : '🔍 检查更新';
    }
    if (el.btnUpdDownload) el.btnUpdDownload.hidden = (s.state !== 'available' || !!s.direct);
    if (el.btnUpdInstall) el.btnUpdInstall.hidden = (s.state !== 'downloaded');
    /* 「打开发布页」：有新版本时一起给出来 —— 万一自动下载这条路不通
       （老版本、缓存、网络特殊），用户还能一键去下载页手动下最新版。
       s.direct = 版本号来自发布页接口、仓库清单还没跟上，这时只有这个按钮管用。 */
    if (el.btnUpdPage) el.btnUpdPage.hidden = !(s.supported && s.available);

    if (el.updDesc) {
      let d = UPD_DEFAULT_DESC;
      if (!s.supported && s.devMode) {
        d = '这是直接跑源码的开发模式，不检查更新。装成正式版之后这里就能一键更新了。';
      } else if (!s.supported) {
        d = '这个版本没有内置更新器（v3.2.1 之前的版本都是这样），只能去发布页手动下载新的安装包。'
          + '手动装一次 v3.2.1 之后，以后就能在这里一键更新了。';
      } else if (s.state === 'available') {
        d = '新版本 v' + s.available + ' 已经发布。点「下载新版本」开始下载，下好再点「重启并安装」。';
      } else if (s.state === 'downloading') {
        d = '正在后台下载，已经完成 ' + (s.percent || 0) + '%。可以继续用软件，下好了会告诉你。';
      } else if (s.state === 'downloaded') {
        d = '新版本已经下载好了。点「重启并安装」会关掉软件、静默装上新版，装完自动重新打开 —— '
          + '待办、备忘、设置和宠物位置都不会丢。';
      } else if (s.state === 'error') {
        d = '检查更新失败：' + (s.error || '未知错误') + '（不影响正常使用，可以稍后再试）';
      } else if (s.state === 'none') {
        d = '已经是最新的了，不用做任何事。';
      }
      el.updDesc.textContent = d;
    }

    /* Release 里的更新说明。
       注意：electron-updater 从 GitHub 拿回来的 releaseNotes 其实是【渲染后的 HTML】
       （会带 <h2>/<ul>/<li>/<g-emoji> 这些），直接 textContent 出来就是一坨标签，
       所以先转成干净的纯文本再显示。 */
    if (el.updNote) {
      const show = !!s.notes && withVer;
      if (el.updNoteRow) el.updNoteRow.hidden = !show;
      if (show) el.updNote.textContent = notesToText(s.notes);
    }
  }

  /* 更新说明 → 干净纯文本。不渲染 HTML（那是远端内容，不往 DOM 里塞标签），
     只把结构还原成「标题 / 换行 / · 列表」这种能直接读的样子。 */
  function notesToText(raw) {
    if (!raw) return '';
    let s = String(raw);

    if (/<\s*[a-z][^>]*>/i.test(s)) {
      s = s
        /* 软换行：<br> 只是同一段里的折行，绝不能当成分段 */
        .replace(/<br\s*\/?>/gi, '\n')
        /* 列表：每个 li 起一行；闭合标签不产生换行，否则每两条之间会多一个空行 */
        .replace(/<li[^>]*>/gi, '\n· ')
        .replace(/<\/(li|ul|ol)>/gi, '')
        .replace(/<(ul|ol)[^>]*>/gi, '')
        /* 硬分段：标题 / 段落 / 引用块前后各留一个空行 */
        .replace(/<h[1-6][^>]*>/gi, '\n\n')
        .replace(/<\/(p|div|h[1-6]|blockquote|tr|table|section)>/gi, '\n\n')
        .replace(/<(p|blockquote|tr|table|section|div)[^>]*>/gi, '\n\n')
        .replace(/<[^>]*>/g, '')
        .replace(/&nbsp;/gi, ' ')
        .replace(/&lt;/gi, '<').replace(/&gt;/gi, '>')
        .replace(/&quot;/gi, '"').replace(/&#0?39;/gi, "'")
        .replace(/&amp;/gi, '&');
    }

    /* 顺手把 markdown 的记号也去掉（万一哪天改回 markdown 格式） */
    s = s
      .replace(/^\s{0,3}#{1,6}\s*/gm, '')
      .replace(/\*\*(.+?)\*\*/g, '$1')
      .replace(/^\s{0,3}[-*+]\s+/gm, '· ')
      .replace(/^\s{0,3}>\s?/gm, '')
      .replace(/`([^`]*)`/g, '$1');

    /* 逐行去掉首尾空白，再把「3 个以上连续换行」压成 2 个（也就是最多一个空行） */
    const text = s
      .split('\n')
      .map(function (t) { return t.replace(/^[\s\u3000]+/, '').replace(/[\s\u3000]+$/, ''); })
      .join('\n')
      .replace(/\n{3,}/g, '\n\n')
      .replace(/^\n+/, '')
      .replace(/\n+$/, '');

    /* 统一成编号列表：老版 Release 说明是「小标题 + · 列表」那种写法，
       直接显示显得乱；把列表项编号成 1. 2. 3.，一眼就能看完有几条改动。
       已经自己编好号的（新版 Release 说明就是这么写的）原样保留。 */
    if (/^\s*\d+[.、)]\s/m.test(text)) return text;
    let n = 0;
    return text.split('\n').map(function (l) {
      if (/^·\s+/.test(l)) {
        n += 1;
        return n + '. ' + l.replace(/^·\s+/, '');
      }
      return l;
    }).join('\n');
  }

  function bindUpdate() {
    if (!el.updCur) return;                 // 页面里没这块 UI 就直接跳过

    if (!native || !native.updateGetState) {
      renderUpdate({
        state: 'unsupported', supported: false, currentVersion: '—',
        autoCheck: false, percent: 0, error: '', available: '', notes: ''
      });
      if (el.btnUpdCheck) el.btnUpdCheck.disabled = true;
      if (el.chkUpdAuto) el.chkUpdAuto.disabled = true;
      return;
    }

    if (el.chkUpdAuto) {
      el.chkUpdAuto.addEventListener('change', function (e) {
        const want = e.target.checked;
        native.updateSetAutoCheck(want).then(function (real) {
          e.target.checked = !!real;
          setCaption(real ? '已开启自动检查更新' : '已关闭自动检查更新（仍可手动点「检查更新」）');
        }).catch(function () { e.target.checked = !want; });
      });
    }

    if (el.updSrcBox) {
      el.updSrcBox.addEventListener('click', function (e) {
        const b = e.target.closest('.upd-src');
        if (!b || !native.updateSetSource) return;
        const want = b.getAttribute('data-src');
        native.updateSetSource(want).then(function (real) {
          setCaption(real === 'auto'
            ? '更新源：自动 —— 每次检查都走最快的源'
            : '更新源已固定为 ' + (real === 'github' ? 'GitHub' : 'Gitee') + '，下次检查更新起生效');
        }).catch(function () { });
      });
    }

    if (el.btnUpdCheck) {
      el.btnUpdCheck.addEventListener('click', function () {
        setCaption('正在检查有没有新版本…');
        native.updateCheck().then(renderUpdate).catch(function () { });
      });
    }

    if (el.btnUpdDownload) {
      el.btnUpdDownload.addEventListener('click', function () {
        el.btnUpdDownload.hidden = true;
        setCaption('开始下载新版本，可以继续用软件');
        native.updateDownload();
      });
    }

    if (el.btnUpdInstall) {
      el.btnUpdInstall.addEventListener('click', function () {
        setCaption('正在安装新版本，软件马上会自己重新打开…');
        native.updateInstall();
      });
    }

    /* 兜底出口：用浏览器打开最新版下载页 */
    if (el.btnUpdPage) {
      el.btnUpdPage.addEventListener('click', function () {
        if (native && native.openUpdatePage) native.openUpdatePage();
        setCaption('已经在浏览器里打开最新版下载页');
      });
    }

    if (native.onUpdateStatus) native.onUpdateStatus(renderUpdate);
    if (native.onUpdateInstalling) native.onUpdateInstalling(function () {
      setCaption('正在安装新版本，软件马上会自己重新打开…');
    });

    /* 首屏主动拉一次：窗口刷新后主进程的 send 是收不到的，只能自己问 */
    native.updateGetState().then(renderUpdate).catch(function () { });
  }

  /* ------------------------------------------------------------ 一键摸鱼
     快捷键由主进程注册（globalShortcut），这里只负责录制和回显。
     录制时用【捕获阶段】监听 + stopPropagation，把按键吃掉，
     免得按 W 触发「立刻喝水」、按空格触发暂停计时。 */
  const MOYU_RESULT = {
    ok: '已生效',
    off: '已关闭',
    empty: '没设置快捷键',
    taken: '被占用了',
    invalid: '不合法'
  };

  let moyuRecording = false;

  function prettyAccel(a) {
    return String(a || '').split('+').join(' + ');
  }

  /* 键盘事件 → Electron 加速键（Ctrl+Alt+M 这种）。不合法返回空串。 */
  function accelFromEvent(e) {
    const k = e.key;
    /* 只按修饰键本身不算，等用户再按一个真键 */
    if (k === 'Control' || k === 'Alt' || k === 'Shift' || k === 'Meta' ||
        k === 'AltGraph' || k === 'CapsLock' || k === 'Dead') return '';

    let key = '';
    if (/^[a-zA-Z]$/.test(k)) key = k.toUpperCase();
    else if (/^[0-9]$/.test(k)) key = k;
    else if (/^F([1-9]|1[0-9]|2[0-4])$/.test(k)) key = k.toUpperCase();
    else {
      const map = {
        ' ': 'Space', 'ArrowUp': 'Up', 'ArrowDown': 'Down', 'ArrowLeft': 'Left', 'ArrowRight': 'Right',
        'Escape': 'Esc', 'Enter': 'Return', 'Tab': 'Tab', 'Backspace': 'Backspace', 'Delete': 'Delete',
        'Insert': 'Insert', 'Home': 'Home', 'End': 'End', 'PageUp': 'PageUp', 'PageDown': 'PageDown',
        'PrintScreen': 'PrintScreen', ',': 'Comma', '.': 'Period', '/': 'Slash', ';': 'Semicolon',
        "'": 'Quote', '[': 'BracketLeft', ']': 'BracketRight', '\\': 'Backslash',
        '-': 'Minus', '=': 'Plus', '`': 'Backquote'
      };
      key = map[k] || '';
    }
    if (!key) return '';

    /* 必须有 Ctrl / Alt / Win，或者干脆用功能键 ——
       否则会抢走正常打字（Shift+A 这种也不算，太容易误触） */
    const strong = e.ctrlKey || e.altKey || e.metaKey;
    const isFn = /^F([1-9]|1[0-9]|2[0-4])$/.test(key);
    if (!strong && !isFn) return '';

    const mods = [];
    if (e.ctrlKey) mods.push('Ctrl');
    if (e.altKey) mods.push('Alt');
    if (e.shiftKey) mods.push('Shift');
    if (e.metaKey) mods.push('Super');
    return mods.concat([key]).join('+');
  }

  function onMoyuKey(e) {
    if (!moyuRecording) return;
    e.preventDefault();
    e.stopPropagation();

    if (e.key === 'Escape') {
      stopMoyuRecord();
      setCaption('已取消录制快捷键');
      return;
    }

    const accel = accelFromEvent(e);
    if (!accel) {
      /* 只按了修饰键，或是不允许的组合：闪一下红边，继续等 */
      if (el.moyuKey) {
        el.moyuKey.classList.add('bad');
        setTimeout(function () { if (el.moyuKey) el.moyuKey.classList.remove('bad'); }, 450);
      }
      return;
    }

    stopMoyuRecord();
    native.moyuSet({ accel: accel }).then(function (st) {
      renderMoyu(st);
      if (st && st.active) setCaption('摸鱼快捷键已设为 ' + prettyAccel(accel));
    }).catch(function () { });
  }

  function stopMoyuRecord() {
    if (!moyuRecording) return;
    moyuRecording = false;
    if (el.moyuKey) el.moyuKey.classList.remove('rec');
    document.removeEventListener('keydown', onMoyuKey, true);
    /* 录制期间主进程把全局热键摘掉了，这里重新注册回去 */
    if (native && native.moyuSuspend) {
      native.moyuSuspend(false).then(renderMoyu).catch(function () { });
    }
  }

  function startMoyuRecord() {
    if (!native || !native.moyuSet || moyuRecording) return;
    moyuRecording = true;
    if (el.moyuKey) {
      el.moyuKey.classList.add('rec');
      el.moyuKey.textContent = '请按组合键…（Esc 取消）';
    }
    /* 先把全局热键摘掉：否则用户按到旧组合，窗口会当场被收走 */
    if (native.moyuSuspend) native.moyuSuspend(true).catch(function () { });
    /* 捕获阶段 + stopPropagation，把按键吃掉，不让它触发页面快捷键 */
    document.addEventListener('keydown', onMoyuKey, true);
  }

  function renderMoyu(st) {
    if (!st) return;
    if (el.chkMoyu) el.chkMoyu.checked = !!st.on;

    if (el.moyuKey && !moyuRecording) {
      el.moyuKey.textContent = st.accel ? prettyAccel(st.accel) : '点这里，然后按组合键';
      el.moyuKey.classList.toggle('bad', !!st.on && !st.active);
    }

    if (el.moyuTarget) {
      if (st.target) {
        el.moyuTarget.textContent = (st.targetIsDoc ? '📄 文档：' : '🖥 程序：') + st.targetName
          + (st.targetIsDoc ? '（打开后会自动最大化）' : '（打开就行，不最大化）');
      } else {
        el.moyuTarget.textContent = '还没选。不选也行 —— 那就只把桌面收干净，不打开任何东西。';
      }
    }
    if (el.moyuClear) el.moyuClear.disabled = !st.target;

    if (el.moyuDesc) {
      let d;
      if (!st.on) {
        d = '一键摸鱼已关闭。勾上「启用一键摸鱼」就能用快捷键了。';
      } else if (!st.active) {
        d = (st.error || '快捷键没注册上') + '（可以点「恢复默认」换成 Ctrl + Alt + M）';
      } else if (st.runtimeError) {
        /* 运行期出错（比如 PowerShell 被杀毒软件拦了、桌面根本没被收起）——
           必须说出来，否则用户只看到「按了没反应」 */
        d = st.runtimeError;
      } else if (st.running) {
        d = '正在摸鱼中：再按一次 ' + prettyAccel(st.accel) + ' 就把刚才收起来的窗口全部还原。';
      } else {
        d = '快捷键 ' + prettyAccel(st.accel) + ' 已生效：按一下收起桌面'
          + (st.target ? '并打开 ' + st.targetName : '') + '，再按一下还原。'
          + (st.autoPicked ? '（默认的 Ctrl + Alt + M 被别的软件占了，自动换成了这个）' : '');
      }
      el.moyuDesc.textContent = d;
      el.moyuDesc.className = 'set-desc' + ((st.on && (!st.active || st.runtimeError)) ? ' moyu-err' : '');
    }

    /* 连击摸鱼：可选键清单由主进程给（页面别自己编，两边会不一致） */
    if (el.chkTap) el.chkTap.checked = !!st.tapOn;
    if (el.tapKey) {
      const list = st.tapKeys || [];
      if (el.tapKey.options.length !== list.length) {
        el.tapKey.innerHTML = '';
        list.forEach(function (k) {
          const o = document.createElement('option');
          o.value = k.id;
          o.textContent = k.label;
          el.tapKey.appendChild(o);
        });
      }
      if (st.tapKey) el.tapKey.value = st.tapKey;
      el.tapKey.disabled = !st.tapOn;
    }
    if (el.tapHint) {
      const gap = st.tapGap || 500;
      const win = st.tapWindow || 1000;
      let t;
      if (!st.on) {
        t = '一键摸鱼关着，连击也不会生效。';
      } else if (!st.tapOn) {
        t = '除了组合键，还可以用「同一个键连按 3 下」触发（默认 ' + (st.tapKeyLabel || 'Ctrl')
          + ' 连按 3 下）。默认关着，要你自己勾上；开启后会有个小程序在后台专门数这个键，'
          + '<b>只数你指定的这个键</b>，不记录其它按键、也不上传任何东西。';
      } else if (st.tapError) {
        t = st.tapError;
      } else if (!st.tapReady) {
        t = '正在启动…';
      } else {
        t = '已生效：' + (st.tapKeyLabel || 'Ctrl') + ' 连按 3 下就摸鱼。'
          + '三下要在 ' + win + ' 毫秒内按完、两下之间不超过 ' + gap + ' 毫秒，'
          + '中间按了别的键要重新数；<b>按住不放不算</b>。';
      }
      el.tapHint.textContent = t;
      el.tapHint.className = 'set-desc' + (st.tapOn && st.tapError ? ' moyu-err' : '');
    }
  }

  function bindMoyu() {
    if (!el.moyuKey) return;                // 页面里没这块 UI

    if (!native || !native.moyuGet) {
      el.moyuKey.disabled = true;
      el.moyuKey.textContent = '仅桌面版可用';
      [el.chkMoyu, el.moyuReset, el.moyuPick, el.moyuClear].forEach(function (n) {
        if (n) n.disabled = true;
      });
      return;
    }

    if (el.chkMoyu) {
      el.chkMoyu.addEventListener('change', function (e) {
        const want = e.target.checked;
        native.moyuSet({ on: want }).then(function (st) {
          renderMoyu(st);
          setCaption(!want ? '一键摸鱼已关闭'
            : (st && st.active ? '一键摸鱼已开启' : '一键摸鱼已开启，但快捷键没注册上'));
        }).catch(function () { e.target.checked = !want; });
      });
    }

    if (el.moyuKey) el.moyuKey.addEventListener('click', startMoyuRecord);

    /* 连击摸鱼：勾选 / 换键都交给主进程去重启键盘钩子 */
    if (el.chkTap) {
      el.chkTap.addEventListener('change', function (e) {
        const want = e.target.checked;
        native.moyuSet({ tapOn: want }).then(function (st) {
          renderMoyu(st);
          setCaption(want ? '连击摸鱼已开启，正在启动键盘钩子…' : '连击摸鱼已关闭');
        }).catch(function () { e.target.checked = !want; });
      });
    }
    if (el.tapKey) {
      el.tapKey.addEventListener('change', function (e) {
        native.moyuSet({ tapKey: e.target.value }).then(function (st) {
          renderMoyu(st);
          if (st && st.tapKeyLabel) setCaption('连击键已设为 ' + st.tapKeyLabel);
        }).catch(function () { });
      });
    }

    if (el.moyuReset) {
      el.moyuReset.addEventListener('click', function () {
        stopMoyuRecord();
        native.moyuReset().then(function (st) {
          renderMoyu(st);
          setCaption('已恢复默认快捷键 ' + prettyAccel(st && st.defaultAccel));
        }).catch(function () { });
      });
    }

    if (el.moyuPick && native.moyuPick) {
      el.moyuPick.addEventListener('click', function () {
        native.moyuPick().then(function (st) {
          renderMoyu(st);
          if (st && st.target) setCaption('伪装目标已设为 ' + st.targetName);
          else setCaption('没有选择文件');
        }).catch(function () { });
      });
    }

    if (el.moyuClear && native.moyuClearTarget) {
      el.moyuClear.addEventListener('click', function () {
        native.moyuClearTarget().then(function (st) {
          renderMoyu(st);
          setCaption('已清除伪装目标，以后按快捷键就只收桌面');
        }).catch(function () { });
      });
    }

    if (native.onMoyuChanged) native.onMoyuChanged(renderMoyu);
    native.moyuGet().then(renderMoyu).catch(function () { });
  }

  /* -------------------------------------------------- 备忘 / 待办 事件绑定 */
  function bindTodoPage() {
    /* 备忘：勾完成 / 改 / 删（事件委托，列表是动态渲染的）。
       已完成的那些行搬去了 #memoDoneBox（和 #memoList 是兄弟节点），所以同一个
       处理函数必须两处都挂 —— 否则已完成那条上的勾选 / 编辑 / 删除 / 补原因全都没反应。 */
    const onMemoRowClick = function (e) {
      const row = e.target.closest ? e.target.closest('.memo-item') : null;
      if (!row) return;
      const roleEl = e.target.closest ? e.target.closest('[data-role]') : null;
      const role = roleEl ? roleEl.dataset.role : '';
      const id = row.dataset.id;
      if (role === 'done') {
        const m = memoById(id);
        if (!m) return;
        /* 来自「我的投稿」的备忘：完成状态跟着投稿走，**不让手点** ——
           投出去（记了「已投稿」）它自己完成、完成时间落在投稿那天；
           返修截止则在记了「提交返修稿」时自己完成、时间落在交稿那天。
           手点会和投稿那边打架（一边完成一边还报着警），所以这里直接拦住，只显示状态。 */
        if (isLinkedMemo(id)) {
          setCaption('这条来自「我的投稿」：完成状态跟着投稿走 —— 投出去 / 交了返修稿时它自己会完成');
          Sound.click();
          return;
        }
        if (m.done) {
          /* 取消完成：回到未完成 */
          m.done = false;
          m.doneAt = 0;
          saveTodoStore();
          renderMemos();
          Sound.click();
        } else if (needLateReasonOnDone(m)) {
          /* 正拖着（或记过延期）、又一直没写原因：完成前先让补一句（也能跳过） */
          openLateFill(m, 'complete');
          Sound.click();
        } else {
          completeMemo(m);
          Sound.click();
        }
      } else if (role === 'edit') {
        openMemoModal(id);
      } else if (role === 'del') {
        deleteMemo(id);
      } else if (role === 'why') {
        /* 卡片上的「补原因」：只补一句原因，不该顺手把这条勾成完成 */
        const m = memoById(id);
        if (m) openLateFill(m, 'reason');
      }
    };
    if (el.memoList) el.memoList.addEventListener('click', onMemoRowClick);
    if (el.memoDoneBox) el.memoDoneBox.addEventListener('click', onMemoRowClick);
    /* 延期统计：点一下展开/收起明细 */
    if (el.memoLateStat) {
      el.memoLateStat.addEventListener('click', function () {
        memoLateOpen = !memoLateOpen;
        renderMemoLateStat();
      });
    }
    /* 已完成那栏：点折叠条展开/收起；展开后「更早的 N 条」再放一批出来 */
    const bindDoneBox = function (which) {
      const bar = which === 'memo' ? el.memoDoneBar : el.todoDoneBar;
      const more = which === 'memo' ? el.memoDoneMore : el.todoDoneMore;
      const rerender = function () { if (which === 'memo') renderMemos(); else renderTodos(); };
      if (bar) {
        bar.addEventListener('click', function () {
          if (which === 'memo') memoDoneOpen = !memoDoneOpen; else todoDoneOpen = !todoDoneOpen;
          rerender();
          Sound.click();
        });
      }
      if (more) {
        more.addEventListener('click', function () {
          if (which === 'memo') memoDoneMore = !memoDoneMore; else todoDoneMore = !todoDoneMore;
          rerender();
          Sound.click();
        });
      }
    };
    bindDoneBox('memo');
    bindDoneBox('todo');
    /* 分类筛选：点一下只看这一类（'' = 全部，'__none' = 未分类） */
    const bindCatFilter = function (box, which) {
      if (!box) return;
      box.addEventListener('click', function (e) {
        const b = e.target.closest ? e.target.closest('.cat-chip') : null;
        if (!b) return;
        catFilter[which] = b.dataset.cat || '';
        if (which === 'todo') renderTodos(); else renderMemos();
        Sound.click();
      });
    };
    bindCatFilter(el.memoCatFilter, 'memo');
    bindCatFilter(el.todoCatFilter, 'todo');

    /* 设置页里的分类管理：改名 / 换色 / 删除 */
    if (el.catManage) {
      el.catManage.addEventListener('click', function (e) {
        const btn = e.target.closest ? e.target.closest('[data-role]') : null;
        const row = e.target.closest ? e.target.closest('.cat-item') : null;
        if (!btn || !row) return;
        const c = catById(row.dataset.id);
        if (!c) return;
        if (btn.dataset.role === 'rename') {
          startCatRename(row, c);
        } else if (btn.dataset.role === 'rename-ok') {
          commitCatRename(row, c);
        } else if (btn.dataset.role === 'rename-cancel') {
          renderCatManage();          // 取消 = 原样重画，什么都不改
        } else if (btn.dataset.role === 'del') {
          const n = catUsage(c.id);
          if (!window.confirm('删除分类「' + c.name + '」？\n\n' +
            (n ? '现在有 ' + n + ' 条内容用了它，会变成「未分类」（内容不会被删）。'
               : '目前没有内容用它。'))) return;
          cats = cats.filter(function (x) { return x.id !== c.id; });
          if (catFilter.memo === c.id) catFilter.memo = '';
          if (catFilter.todo === c.id) catFilter.todo = '';
          /* 分类没了，条目上那个 cat 也要清掉：不然会留一个指向不存在分类的脏 id */
          memos.forEach(function (m) { if (m.cat === c.id) m.cat = ''; });
          todos.forEach(function (t) { if (t.cat === c.id) t.cat = ''; });
          saveCats();
          saveTodoStore();
          renderCats();
          catMsg('分类「' + escapeHtml(c.name) + '」已删除，里面的内容没动');
        }
      });
      /* 换色：即时生效，但不重画管理区（重画会把色盘弹层关掉） */
      el.catManage.addEventListener('input', function (e) {
        const inp = e.target;
        if (!inp || inp.dataset.role !== 'color') return;
        const row = inp.closest ? inp.closest('.cat-item') : null;
        if (!row) return;
        const c = catById(row.dataset.id);
        if (!c) return;
        c.color = inp.value;
        saveCats();
        const dot = row.querySelector('.cat-dot');
        if (dot) dot.style.background = c.color;
        renderMemos();
        renderTodos();
      });
      /* 改名输入框：回车 = 保存，Esc = 取消 */
      el.catManage.addEventListener('keydown', function (e) {
        const inp = e.target;
        if (!inp || !inp.classList || !inp.classList.contains('cat-edit-input')) return;
        const row = inp.closest ? inp.closest('.cat-item') : null;
        const c = row ? catById(row.dataset.id) : null;
        if (e.key === 'Enter') { e.preventDefault(); commitCatRename(row, c); }
        else if (e.key === 'Escape') { e.preventDefault(); renderCatManage(); }
      });
    }
    if (el.btnCatAdd) {
      el.btnCatAdd.addEventListener('click', function () {
        const c = createCat(el.catNewName && el.catNewName.value, catMsg);
        if (!c) { try { if (el.catNewName) el.catNewName.focus(); } catch (e) { } return; }
        if (el.catNewName) el.catNewName.value = '';
      });
    }
    /* 备忘栏头上那个「🗂 分类」按钮（和「＋ 新增备忘」平级）：点一下展开/收起下面的管理区 */
    if (el.btnCatManage) {
      el.btnCatManage.addEventListener('click', function () {
        catBarOpen = !catBarOpen;
        if (el.secCat) el.secCat.hidden = !catBarOpen;
        el.btnCatManage.textContent = catBarOpen ? '🧩 收起分类' : '🧩 分类';
        Sound.click();
      });
    }
    /* 弹窗下拉里的「＋ 新建分类…」：就地展开一行输入，建完立刻选中它。
       建分类只走 createCat（和分类管理里那个按钮是同一份代码）；改名/换色/删除不在这儿做。 */
    const bindCatNew = function (sel, rowId, inputId, okId, curFn) {
      if (!sel) return;
      const row = document.getElementById(rowId);
      const inp = document.getElementById(inputId);
      const ok = document.getElementById(okId);
      sel.addEventListener('change', function () {
        if (sel.value !== CAT_NEW_VALUE) return;
        sel.value = curFn();                       // 别让「＋ 新建分类…」真成了选中值
        if (row) row.hidden = false;
        if (inp) { inp.value = ''; try { inp.focus(); } catch (e) { } }
      });
      const submit = function () {
        const c = createCat(inp && inp.value, function (m) { setCaption(m); });
        if (!c) { try { if (inp) inp.focus(); } catch (e) { } return; }
        if (inp) inp.value = '';
        if (row) row.hidden = true;
        fillCatSelect(sel, c.id);                  // 下拉重建，新分类直接选中
      };
      if (ok) ok.addEventListener('click', submit);
      if (inp) inp.addEventListener('keydown', function (e) {
        if (e.key === 'Enter') { e.preventDefault(); submit(); }
        else if (e.key === 'Escape') { e.preventDefault(); if (inp) inp.value = ''; if (row) row.hidden = true; }
      });
    };
    bindCatNew(el.memoCat, 'memoCatNewRow', 'memoCatNew', 'memoCatNewOk', function () {
      const m = editingMemoId ? memoById(editingMemoId) : null;
      return (m && m.cat && catById(m.cat)) ? m.cat : '';
    });
    bindCatNew(el.todoCat, 'todoCatNewRow', 'todoCatNew', 'todoCatNewOk', function () {
      const t = editingTodoId ? todoById(editingTodoId) : null;
      return (t && t.cat && catById(t.cat)) ? t.cat : '';
    });
    if (el.catNewName) {
      el.catNewName.addEventListener('keydown', function (e) {
        if (e.key === 'Enter' && el.btnCatAdd) el.btnCatAdd.click();
      });
    }
    if (el.btnAddMemo) el.btnAddMemo.addEventListener('click', function () { Sound.click(); openMemoModal(null); });
    if (el.memoSave) el.memoSave.addEventListener('click', saveMemoModal);
    if (el.memoCancel) el.memoCancel.addEventListener('click', closeMemoModal);
    if (el.memoClose) el.memoClose.addEventListener('click', closeMemoModal);
    if (el.memoDueOn) el.memoDueOn.addEventListener('change', function () { paintMemoDueUI(el.memoDueOn.checked); });
    /* 点遮罩关弹窗前先看一眼：弹窗里有没写完的文字（正文/新分类名）就别关，
       免得手滑点到弹窗外面，辛辛苦苦敲的字全没了。全空着才按老习惯关。
       只看看得见的输入框：藏起来的「新建分类」框若残留旧文字，不该拦着关弹窗。 */
    function overlayHasTyping(overlay) {
      if (!overlay) return false;
      const list = overlay.querySelectorAll('input[type="text"], textarea');
      for (let i = 0; i < list.length; i++) {
        if (!list[i].offsetParent) continue;
        if ((list[i].value || '').trim() !== '') return true;
      }
      return false;
    }
    if (el.memoOverlay) el.memoOverlay.addEventListener('click', function (e) {
      if (e.target === el.memoOverlay && !overlayHasTyping(el.memoOverlay)) closeMemoModal();
    });
    /* 「补填延期原因」弹窗：保存=写原因（正在完成的话顺带完成），第二个按钮按来源变
       （跳过直接完成 / 保存并完成 / 取消）；✕、点遮罩、Esc 都只是关掉，不改任何状态。 */
    if (el.lateFillSave) el.lateFillSave.addEventListener('click', function () { Sound.click(); finishLateFill(lateFillSaveAct); });
    if (el.lateFillSkip) el.lateFillSkip.addEventListener('click', function () { Sound.click(); finishLateFill(lateFillSkipAct); });
    if (el.lateFillClose) el.lateFillClose.addEventListener('click', function () { finishLateFill('close'); });
    if (el.lateFillOverlay) {
      el.lateFillOverlay.addEventListener('click', function (e) {
        if (e.target === el.lateFillOverlay) finishLateFill('close');
      });
    }
    if (el.lateFillInput) {
      el.lateFillInput.addEventListener('input', lateFillChipPaint);
      el.lateFillInput.addEventListener('keydown', function (e) {
        if (e.key === 'Enter') { e.preventDefault(); finishLateFill(lateFillSaveAct); }
        else if (e.key === 'Escape') { e.preventDefault(); finishLateFill('close'); }
      });
    }

    /* 待办：勾完成 / 改 / 删（同理，已完成那栏也要挂） */
    const onTodoRowClick = function (e) {
      const row = e.target.closest ? e.target.closest('.todo-item') : null;
      if (!row) return;
      const roleEl = e.target.closest ? e.target.closest('[data-role]') : null;
      const role = roleEl ? roleEl.dataset.role : '';
      const id = row.dataset.id;
      if (role === 'done') toggleTodoDone(id);
      else if (role === 'edit') openTodoModal(id);
      else if (role === 'del') deleteTodo(id);
    };
    if (el.todoList) el.todoList.addEventListener('click', onTodoRowClick);
    if (el.todoDoneBox) el.todoDoneBox.addEventListener('click', onTodoRowClick);
    if (el.btnAddTodo) el.btnAddTodo.addEventListener('click', function () { Sound.click(); openTodoModal(null); });
    if (el.tdSave) el.tdSave.addEventListener('click', saveTodoModal);
    if (el.tdCancel) el.tdCancel.addEventListener('click', closeTodoModal);
    if (el.tdClose) el.tdClose.addEventListener('click', closeTodoModal);
    if (el.todoOverlay) el.todoOverlay.addEventListener('click', function (e) {
      if (e.target === el.todoOverlay && !overlayHasTyping(el.todoOverlay)) closeTodoModal();
    });
    if (el.tdQuick) {
      el.tdQuick.addEventListener('click', function (e) {
        const b = e.target.closest ? e.target.closest('button') : null;
        if (b) { applyTodoQuick(b); Sound.click(); }
      });
    }
    if (el.tdText) {
      el.tdText.addEventListener('keydown', function (e) {
        if (e.key === 'Enter') saveTodoModal();
      });
    }

    /* 标签栏 */
    if (el.tabbar) {
      el.tabbar.addEventListener('click', function (e) {
        const b = e.target.closest ? e.target.closest('.tab-btn') : null;
        if (!b) return;
        Sound.click();
        openTab(b.dataset.tab);
      });
    }
  }

  /* ---------------------------------------------- 桌面宠物 / 宠物说话对接 */
  function bindDesktopPet() {
    /* 勾选框：主进程才是权威（托盘菜单也能改），这里只做「请求 + 跟随」 */
    if (el.chkDesktopPet) {
      el.chkDesktopPet.addEventListener('change', function (e) {
        const want = e.target.checked;
        Sound.click();
        if (native && native.setPetOn) {
          native.setPetOn(want).then(function (real) {
            e.target.checked = !!real;
            settings.petOn = !!real;
            saveSettings();
            pushState();
          }).catch(function () { e.target.checked = !want; });
        } else {
          e.target.checked = false;
        }
      });
    }
    if (native && native.onPetOnChanged) {
      native.onPetOnChanged(function (on) {
        if (el.chkDesktopPet) el.chkDesktopPet.checked = !!on;
        settings.petOn = !!on;
        saveSettings();
        pushState();
      });
    }

    /* 「桌宠始终最前」：和上面同一套（主进程是权威，托盘菜单也能改）。
       默认不勾 = 保持系统原本的置顶规则；勾上后由主进程定期把桌宠重新提到最上面。 */
    if (el.chkPetTop) {
      el.chkPetTop.addEventListener('change', function (e) {
        const want = e.target.checked;
        Sound.click();
        if (native && native.setPetTop) {
          native.setPetTop(want).then(function (real) {
            e.target.checked = !!real;
            settings.petTop = !!real;
            saveSettings();
            pushState();
            setCaption(real
              ? '桌宠会<b>一直保持在最前面</b>（被别的置顶窗口盖住时会自动提回来）'
              : '桌宠恢复成<b>系统原本的置顶规则</b>');
          }).catch(function () { e.target.checked = !want; });
        } else {
          e.target.checked = false;
        }
      });
    }
    if (native && native.onPetTopChanged) {
      native.onPetTopChanged(function (on) {
        if (el.chkPetTop) el.chkPetTop.checked = !!on;
        settings.petTop = !!on;
        saveSettings();
        pushState();
      });
    }

    /* 桌面日历：和桌面宠物同一套（主进程是权威，托盘菜单也能改） */
    if (el.chkDesktopCal) {
      el.chkDesktopCal.addEventListener('change', function (e) {
        const want = e.target.checked;
        Sound.click();
        if (native && native.setCalOn) {
          native.setCalOn(want).then(function (real) {
            e.target.checked = !!real;
            settings.calOn = !!real;
            saveSettings();
            pushState();
            if (real) setCaption('桌面日历已显示：拖到顺手的位置，点格子看当天待办');
          }).catch(function () { e.target.checked = !want; });
        } else {
          e.target.checked = false;
        }
      });
    }
    if (native && native.onCalOnChanged) {
      native.onCalOnChanged(function (on) {
        if (el.chkDesktopCal) el.chkDesktopCal.checked = !!on;
        settings.calOn = !!on;
        saveSettings();
        pushState();
      });
    }
    /* 在日历窗里勾了「完成」——改的还是同一份数据，改完照常存盘并推回日历 */
    if (native && native.onCalToggleTodo) {
      native.onCalToggleTodo(function (id) {
        if (!id) return;
        toggleTodoDone(String(id));
      });
    }
    /* 左栏的备忘录同理 */
    if (native && native.onCalToggleMemo) {
      native.onCalToggleMemo(function (id) {
        if (!id) return;
        const m = memoById(String(id));
        if (!m) return;
        if (m.done) {
          m.done = false;
          m.doneAt = 0;
          saveTodoStore();
          renderMemos();
        } else {
          /* 日历窗那么小、没法弹「补原因」，先照常完成；
             事后再从主界面卡片上的「补原因」补一句就行 */
          completeMemo(m);
        }
        Sound.click();
      });
    }
    /* 日历左栏直接新增一条备忘：写进同一份数据，存完推回日历 */
    if (native && native.onCalAddMemo) {
      native.onCalAddMemo(function (text) {
        const t = String(text || '').trim();
        if (!t) return;
        memos.unshift({ id: newLocalId('m'), text: t.slice(0, 500), done: false, at: Date.now() });
        saveTodoStore();
        renderMemos();
        Sound.click();
      });
    }
    /* 日历右上角「＋」：直接把主界面的新增待办弹窗打开 */
    if (native && native.onCalAddTodo) {
      native.onCalAddTodo(function () {
        showWindowSelf();
        openTab('todo');
        openTodoModal(null);
      });
    }
    /* 日历「点某天 → 当天清单右上角 ＋ → 加待办 / 加备忘」：
       走的就是正常的新增弹窗，只把日期预填成那一天；存完 saveTodoStore 会推回日历同步。 */
    if (native && native.onCalAddTodoOn) {
      native.onCalAddTodoOn(function (key) {
        showWindowSelf();
        openTab('todo');
        openTodoModal(null, String(key || ''));
      });
    }
    if (native && native.onCalAddMemoOn) {
      native.onCalAddMemoOn(function (key) {
        showWindowSelf();
        openTab('home');
        openMemoModal(null, String(key || ''));
      });
    }
    /* 日历当天清单里点「✏️」：打开修改弹窗（标题栏那个页签也切到待办页） */
    if (native && native.onCalEditTodo) {
      native.onCalEditTodo(function (id) {
        if (!id || !todoById(String(id))) return;
        showWindowSelf();
        openTab('todo');
        openTodoModal(String(id));
      });
    }
    /* 日历里点「🗑」并确认过了：这里直接删，不再弹一次系统对话框 */
    if (native && native.onCalDeleteTodo) {
      native.onCalDeleteTodo(function (id) {
        const t = todoById(String(id));
        if (!t) return;
        todos = todos.filter(function (x) { return x.id !== t.id; });
        saveTodoStore();
        renderTodos();
        setCaption('已删除待办：<b>' + escapeHtml(t.text) + '</b>');
      });
    }
    /* 日历右上角那个 🌙/☀：在这里翻设置（真值在这边），翻完推回去 */
    if (native && native.onCalToggleTheme) {
      native.onCalToggleTheme(function () {
        settings.calTheme = settings.calTheme === 'dark' ? 'light' : 'dark';
        saveSettings();
        paintCalStyle();
        pushCalStyle();
        setCaption(settings.calTheme === 'dark' ? '桌面日历已切成深色' : '桌面日历已切成浅色');
      });
    }
    /* 日历头部 −/＋：主进程已经先把窗口调好了，这里只负责记住缩放值 */
    if (native && native.onCalZoom) {
      native.onCalZoom(function (scale) {
        const s = Math.min(1.5, Math.max(0.8, +scale || 1));
        if (s === settings.calScale) return;
        settings.calScale = s;
        saveSettings();
        pushCalStyle();
      });
    }
    /* 日历头部 🔓/🔒：固定之后不能拖动、也点不开某天 */
    if (native && native.onCalToggleLock) {
      native.onCalToggleLock(function () {
        settings.calLocked = !settings.calLocked;
        saveSettings();
        pushCalStyle();
        setCaption(settings.calLocked
          ? '桌面日历已固定：拖不动，也点不开某天了'
          : '桌面日历已解锁：可以拖动、也能点开某天');
      });
    }

    /* 设置页里的「桌面日历」外观：开关（和主界面那一行同一个） + 主题 + 不透明度 */
    if (el.chkCalSet) {
      el.chkCalSet.addEventListener('change', function (e) {
        const want = !!e.target.checked;
        Sound.click();
        if (native && native.setCalOn) {
          native.setCalOn(want).then(function (real) {
            el.chkCalSet.checked = !!real;
            if (el.chkDesktopCal) el.chkDesktopCal.checked = !!real;
            settings.calOn = !!real;
            saveSettings();
            pushState();
          }).catch(function () { e.target.checked = !want; });
        } else { e.target.checked = false; }
      });
    }
    if (el.calThemeSeg) {
      el.calThemeSeg.addEventListener('click', function (e) {
        const b = e.target.closest ? e.target.closest('button[data-theme]') : null;
        if (!b) return;
        settings.calTheme = b.dataset.theme === 'dark' ? 'dark' : 'light';
        saveSettings();
        paintCalStyle();
        pushCalStyle();
        Sound.click();
      });
    }
    if (el.calOpa) {
      el.calOpa.addEventListener('input', function (e) {
        settings.calOpacity = Math.min(100, Math.max(35, Math.round(+e.target.value) || 97));
        if (el.calOpaOut) el.calOpaOut.textContent = settings.calOpacity + '%';   // 文字跟手
        pushCalStyle();                                                          // 立刻生效
      });
      el.calOpa.addEventListener('change', function () { saveSettings(); });
    }

    /* 护眼模式：状态由主进程持有（它要落盘、还要在休眠唤醒后自动重设），
       页面这边只负责显示和转发点击。 */
    if (el.chkEyeCare) {
      el.chkEyeCare.addEventListener('change', function (e) {
        Sound.click();
        eyeCareRequest(e.target.checked, null, e.target);
      });
    }
    if (el.chkEyeSet) {
      el.chkEyeSet.addEventListener('change', function (e) {
        Sound.click();
        eyeCareRequest(e.target.checked, null, e.target);
      });
    }
    if (el.eyeK) {
      el.eyeK.addEventListener('input', function (e) {
        const k = +e.target.value;
        if (el.eyeKOut) el.eyeKOut.textContent = k + 'K';   // 文字立刻跟手
        eyeKPending = k;
        if (eyeKTimer) clearTimeout(eyeKTimer);
        eyeKTimer = setTimeout(function () {
          eyeKTimer = null;
          eyeCareRequest(true, eyeKPending, el.eyeK);       // 松手才真的去改色温
        }, 220);
      });
    }
    if (el.chkEyeQuitRestore) {
      el.chkEyeQuitRestore.addEventListener('change', function (e) {
        const want = !!e.target.checked;
        if (!native || !native.eyeCareSetRestoreOnQuit) { e.target.checked = !want; return; }
        native.eyeCareSetRestoreOnQuit(want).then(function (st) {
          paintEyeCare(st, false);
          setCaption(want ? '退出程序时会还原色温'
            : '已改为「退出后保持护眼色温」：关掉程序屏幕也会一直是暖的');
        }).catch(function () { e.target.checked = !want; });
      });
    }
    if (native && native.onEyeCareChanged) {
      native.onEyeCareChanged(function (st) {
        /* 拖动期间别让主进程的回报把滑杆拽回去 */
        if (!eyeKTimer) paintEyeCare(st, false);
        else paintEyeCare({ on: st.on, busy: st.busy, kelvin: eyeKPending, applied: st.applied, error: st.error }, false);
      });
    }

    /* 桌面上的宠物被点了一下：主进程来要「气泡里说什么」，
       这里用现成的时辰 + 下一次提醒文案回过去。 */
    if (native && native.onPetTalkRequest) {
      native.onPetTalkRequest(function () {
        if (!native.petTalkData) return;
        const cur = currentShichen();
        native.petTalkData({
          head: '现在是 ' + cur.name + '（' + cur.label + '）',
          mer: cur.meridian + '当令 · 宜' + cur.tag,
          tip: cur.tip,
          next: nextReminderText(),
          todos: bubbleTodos()
        });
      });
    }
  }

  /* ================================================================ 十二时辰 */
  function currentShichen(d) {
    const h = (d || new Date()).getHours();
    for (let i = 0; i < SHICHEN.length; i++) {
      const s = SHICHEN[i];
      if (s.from < s.to) {
        if (h >= s.from && h < s.to) return s;
      } else if (h >= s.from || h < s.to) {   // 子时跨午夜
        return s;
      }
    }
    return SHICHEN[0];
  }

  function renderShichen() {
    const cur = currentShichen();
    el.scNow.textContent = cur.name;
    el.scNowSub.textContent = cur.label + ' · ' + cur.meridian + '当令 · 宜' + cur.tag;
    el.scTip.textContent = cur.tip;
    el.scList.innerHTML = '';
    SHICHEN.forEach(function (s) {
      const row = document.createElement('div');
      row.className = 'sc-row' + (s === cur ? ' on' : '');
      const sn = document.createElement('span'); sn.className = 'sn'; sn.textContent = s.name;
      const st = document.createElement('span'); st.className = 'st'; st.textContent = s.label;
      const sm = document.createElement('span'); sm.className = 'sm'; sm.textContent = s.meridian;
      const sx = document.createElement('span'); sx.className = 'sx'; sx.textContent = s.tip;
      row.appendChild(sn); row.appendChild(st); row.appendChild(sm); row.appendChild(sx);
      el.scList.appendChild(row);
    });
  }

  function openShichen() {
    renderShichen();
    el.scOverlay.hidden = false;
    const on = el.scList.querySelector('.sc-row.on');
    if (on && on.scrollIntoView) {
      try { on.scrollIntoView({ block: 'center' }); } catch (e) { }
    }
  }
  function closeShichen() { el.scOverlay.hidden = true; }

  /* ================================================== 今日黄历（宜忌） */
  let almanacDate = '';

  function renderAlmanac() {
    if (!el.alGz) return;
    const al = almanacOf(new Date());
    almanacDate = todayKey();
    const gz = document.createElement('b');
    gz.textContent = al.day;
    el.alGz.textContent = '';
    el.alGz.appendChild(document.createTextNode(al.year + '年 ' + al.month + '月 '));
    el.alGz.appendChild(gz);
    el.alGz.appendChild(document.createTextNode('日 · ' + al.jc.name + '日 · ' + al.jie));
    el.alYi.textContent = al.jc.yi;
    el.alJi.textContent = al.jc.ji;
  }

  /* 桌面宠物「说话」已经搬到宠物窗那边（pet.js + 主进程的 pet-talk-data），
     这里只留下供它使用的一句话文案。 */

  /* 最近要到的提醒，作为气泡最后一行 */
  /* 气泡里附带「今日要处理」：① 今天到点的待办（没做完的排前面），
     ② 截止在今天、或已经过期但还没完成的备忘（📌）。各最多给 3 条，多了写「还有 N 条」。
     两边都没有就返回 null —— 主进程据此决定气泡长不长高。 */
  const BUBBLE_TODO_MAX = 3;
  function bubbleMemoDeadlines(now, sameDay) {
    const list = memos.filter(function (m) {
      return m && !m.done && m.dueAt && (sameDay(m.dueAt) || m.dueAt <= now.getTime());
    }).sort(function (a, b) { return a.dueAt - b.dueAt; });
    if (!list.length) return null;
    const shown = list.slice(0, BUBBLE_TODO_MAX);
    return {
      total: list.length,
      left: list.filter(function (m) { return !m.done; }).length,
      items: shown.map(function (m) {
        return { time: localTimeValue(new Date(m.dueAt)), text: m.text, done: false };
      }),
      more: Math.max(0, list.length - shown.length)
    };
  }
  function bubbleTodos() {
    const now = new Date();
    const y = now.getFullYear(), mo = now.getMonth(), da = now.getDate();
    const sameDay = function (ms) {
      const d = new Date(ms);
      return d.getFullYear() === y && d.getMonth() === mo && d.getDate() === da;
    };
    const list = todos.filter(function (t) { return t && t.dueAt && sameDay(t.dueAt); })
      .sort(function (a, b) {
        if (a.done !== b.done) return a.done ? 1 : -1;   // 没做完的排前面
        return a.dueAt - b.dueAt;
      });
    const md = bubbleMemoDeadlines(now, sameDay);
    if (!list.length && !md) return null;
    const shown = list.slice(0, BUBBLE_TODO_MAX);
    return {
      total: list.length,
      left: list.filter(function (t) { return !t.done; }).length,
      items: shown.map(function (t) {
        return { time: localTimeValue(new Date(t.dueAt)), text: t.text, done: !!t.done };
      }),
      more: Math.max(0, list.length - shown.length),
      memos: md
    };
  }

  function nextReminderText() {
    let best = null, bestIt = null;
    settings.items.forEach(function (it) {
      if (!it.enabled) return;
      const t = rt.timers[it.id];
      if (!t) return;
      if (best === null || t.remaining < best) { best = t.remaining; bestIt = it; }
    });
    if (!bestIt) return '现在没有开启的提醒事项';
    if (rt.sleeping) return '电脑睡着中 · 计时已暂停';
    const m = Math.max(1, Math.round(best / 60));
    return '再过约 ' + m + ' 分钟该' + bestIt.name + '了';
  }

  /* ====================================================== 添加 / 编辑事项 */
  let editingId = null;
  let pickedEmoji = '⏰';

  function renderEmojiPick() {
    el.itEmoji.innerHTML = '';
    EMOJI_PICK.forEach(function (e) {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = e;
      b.classList.toggle('on', e === pickedEmoji);
      b.addEventListener('click', function () { pickedEmoji = e; renderEmojiPick(); });
      el.itEmoji.appendChild(b);
    });
  }

  function openItemModal(id) {
    editingId = id || null;
    const it = id ? itemById(id) : null;
    el.itTitle.textContent = it ? '修改提醒事项' : '添加提醒事项';
    el.itName.value = it ? it.name : '';
    el.itMinutes.value = it ? it.minutes : 30;
    pickedEmoji = it ? it.emoji : '⏰';
    el.itName.style.borderColor = '';
    renderEmojiPick();
    el.itemOverlay.hidden = false;
    setTimeout(function () { try { el.itName.focus(); } catch (e) { } }, 50);
  }
  function closeItemModal() { el.itemOverlay.hidden = true; }

  function saveItemModal() {
    const name = el.itName.value.trim().slice(0, 12);
    if (!name) {
      el.itName.style.borderColor = '#e5484d';
      try { el.itName.focus(); } catch (e) { }
      return;
    }
    const minutes = clamp(Math.round(+el.itMinutes.value) || 30, 1, 600);

    if (editingId) {
      const it = itemById(editingId);
      if (it) {
        it.name = name;
        it.emoji = pickedEmoji;
        it.minutes = minutes;
        it.title = '该' + name + '啦！';
        it.desc = '到点啦，' + name + '的时间到了。';
        it.voice = '该' + name + '了';
        it.done = '我完成了';
        resetTimer(editingId);
      }
    } else {
      const it = makeItem(name, pickedEmoji, minutes);
      settings.items.push(it);
      resetTimer(it.id);
    }

    saveSettings();
    renderPanels();
    render();
    pushState();
    closeItemModal();
    Sound.click();
    setCaption('已保存提醒：<b>' + name + '</b>，每 ' + minutes + ' 分钟一次');
  }

  function deleteItem(id) {
    const it = itemById(id);
    if (!it) return;
    if (!window.confirm('确定删除「' + it.name + '」这条提醒吗？')) return;
    const i = itemIndex(id);
    if (i < 0) return;
    settings.items.splice(i, 1);
    delete rt.timers[id];
    if (stats.counts) delete stats.counts[id];
    saveSettings();
    saveStats();
    renderPanels();
    render();
    pushState();
    setCaption('已删除提醒：<b>' + it.name + '</b>');
  }

  /* ================================================================ 渲染 */
  const QUICK_MINUTES = [15, 30, 45, 60, 90];

  /* 给某条提醒挑一个本地音乐当提示音。已设过自定义时先弹三选一：
     换一个 / 改回默认 / 取消（取消 = 保留现在的，什么都不动）。
     v4.8.7 以前「取消」被设计成改回默认，朋友反馈不直觉，已改。 */
  async function pickItemSound(id) {
    const it = itemById(id);
    if (!it || !native || !native.pickMusic) return;
    if (it.sound) {
      let act = 2;                                   // 默认按「取消」处理
      if (native.soundPickChoice) {
        try { act = await native.soundPickChoice(it.name, it.sound); } catch (e) { act = 2; }
      } else {
        /* 老主进程没有三选一就退回 confirm（取消=保留，不再改回默认） */
        act = window.confirm(it.name + ' 现在用的是自定义提示音：\n' + it.sound +
          '\n\n确定 = 重新选一个；取消 = 保留现在的提示音') ? 0 : 2;
      }
      if (act === 1) {
        it.sound = '';
        saveSettings();
        renderPanels();
        setCaption('<b>' + it.name + '</b> 的提示音已改回默认');
        return;
      }
      if (act !== 0) return;                         // 取消 / 关窗 = 什么都不改
    }
    let p = '';
    try { p = await native.pickMusic(); } catch (e) { p = ''; }
    if (!p) return;
    it.sound = p;
    saveSettings();
    renderPanels();
    setCaption('<b>' + it.name + '</b> 的提示音已设为：' + baseName(p) + '（再点一次 🔔 可以换一个或改回默认）');
  }

  /* 待办提示音按钮上的字：设过就显示「自定义提示音」 */
  function updateTodoSoundBtn() {
    if (!el.btnTodoSound) return;
    if (settings.todoSound) {
      el.btnTodoSound.textContent = '🔔 自定义提示音';
      el.btnTodoSound.title = '当前：' + settings.todoSound + '\n（点一下可以换一个、改回默认，或取消保持不变）';
    } else {
      el.btnTodoSound.textContent = '🔔 提示音';
      el.btnTodoSound.title = '给待办到点提醒指定一个自己的提示音（不指定就用默认的）';
    }
  }

  /* 待办提示音：一次给所有待办到点设一个提示音 */
  function bindTodoSoundBtn() {
    if (!el.btnTodoSound || el.btnTodoSound.dataset.bound) return;
    el.btnTodoSound.dataset.bound = '1';
    el.btnTodoSound.addEventListener('click', async function () {
      if (!native || !native.pickMusic) return;
      if (settings.todoSound) {
        /* v4.8.7：三选一（换一个 / 改回默认 / 取消）。取消 = 保留现在的自定义提示音，
           以前「取消」会把它清掉，朋友反馈不直觉。 */
        let act = 2;
        if (native.soundPickChoice) {
          try { act = await native.soundPickChoice('', settings.todoSound); } catch (e) { act = 2; }
        } else {
          act = window.confirm('待办到点现在用的是自定义提示音：\n' + settings.todoSound +
            '\n\n确定 = 重新选一个；取消 = 保留现在的提示音') ? 0 : 2;
        }
        if (act === 1) {
          settings.todoSound = '';
          saveSettings();
          updateTodoSoundBtn();
          setCaption('待办提示音已改回默认');
          return;
        }
        if (act !== 0) return;         // 取消 / 关窗 = 什么都不改
      }
      let p = '';
      try { p = await native.pickMusic(); } catch (e) { p = ''; }
      if (!p) return;
      settings.todoSound = p;
      saveSettings();
      updateTodoSoundBtn();
      setCaption('待办到点的提示音已设为：' + baseName(p) + '（点一下按钮可以换一个或改回默认）');
    });
    updateTodoSoundBtn();
  }

  function buildPanel(it, idx) {
    const art = document.createElement('article');
    art.className = 'card panel';
    art.dataset.id = it.id;
    art.style.setProperty('--accent', it.color || PALETTE[idx % PALETTE.length]);
    art.innerHTML =
      '<header class="panel-head">' +
        '<h2><span class="ico"></span><span class="pname"></span></h2>' +
        '<div class="panel-tools">' +
          '<button class="icon-btn sound" data-role="sound" title="给这条提醒指定一个提示音">🔔</button>' +
          '<button class="icon-btn" data-role="edit" title="改名称 / 图标 / 间隔">编辑</button>' +
          '<button class="icon-btn del" data-role="del" title="删除这条提醒">删除</button>' +
          '<label class="switch" title="启用 / 停用">' +
            '<input type="checkbox" data-role="enable"><span class="slider"></span></label>' +
        '</div>' +
      '</header>' +
      '<div class="panel-body">' +
        '<div class="ring-wrap">' +
          '<svg class="ring" viewBox="0 0 120 120" aria-hidden="true">' +
            '<circle class="ring-bg" cx="60" cy="60" r="52"></circle>' +
            '<circle class="ring-fg" cx="60" cy="60" r="52" data-role="ring"></circle>' +
          '</svg>' +
          '<div class="ring-text"><b data-role="countdown">--:--</b><small>下次提醒</small></div>' +
        '</div>' +
        '<div class="ctrl">' +
          '<div class="row"><span class="label">间隔</span>' +
            '<input type="number" data-role="minutes" min="1" max="600" step="1">' +
            '<span class="unit">分钟</span></div>' +
          '<div class="quick"></div>' +
          '<div class="actions">' +
            '<button class="btn sm" data-role="reset">重置本轮</button>' +
            '<button class="btn sm" data-role="skip">立即提醒</button>' +
          '</div>' +
          '<div class="stat">今日已 <b data-role="count">0</b> 次 · 每日目标 ' +
            '<input type="number" class="goal-input" data-role="goal" min="1" max="99" step="1" title="每天想做几次，直接改这里"> 次</div>' +
          '<div class="bar"><i data-role="bar"></i></div>' +
        '</div>' +
      '</div>';

    /* 文本一律用 textContent 填，避免名字里的符号被当成 HTML */
    $('.ico', art).textContent = it.emoji || '⏰';
    $('.pname', art).textContent = it.name;
    $('[data-role="enable"]', art).checked = it.enabled;
    $('[data-role="minutes"]', art).value = it.minutes;
    $('[data-role="goal"]', art).value = it.goal || 8;
    const quick = $('.quick', art);
    QUICK_MINUTES.forEach(function (m) {
      const b = document.createElement('button');
      b.className = 'mini';
      b.dataset.min = String(m);
      b.textContent = m + '分';
      quick.appendChild(b);
    });
    return art;
  }

  function renderPanels() {
    el.panelList.innerHTML = '';
    settings.items.forEach(function (it, i) {
      el.panelList.appendChild(buildPanel(it, i));
    });
    capPanelList();
  }

  /* 提醒事项多了以后，整个界面不能被撑长（那样等比缩放会把字越缩越小）。
     这里量一下「列表之外」占了多少高度，把剩下的留给列表，多出来的就滚动看。 */
  function capPanelList() {
    const list = el.panelList;
    const app = $('#app');
    if (!list || !app) return;

    list.style.maxHeight = 'none';
    const others = app.offsetHeight - list.offsetHeight;   // offsetHeight 不含 transform 缩放
    const room = DESIGN_H - others;

    if (list.offsetHeight > room && room > 200) {
      list.style.maxHeight = Math.round(room) + 'px';
      list.classList.add('scrollable');
    } else {
      list.style.maxHeight = 'none';
      list.classList.remove('scrollable');
    }
    requestFit();
  }

  /* 同一秒内的多个 tick 只推进计时，不重复替换相同的文本节点。 */
  function setTextIfChanged(node, value) {
    if (node.textContent !== value) node.textContent = value;
  }

  function render() {
    const now = new Date();
    const p = function (n) { return String(n).padStart(2, '0'); };
    setTextIfChanged(el.clock, p(now.getHours()) + ':' + p(now.getMinutes()) + ':' + p(now.getSeconds()));
    const wk = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'][now.getDay()];
    setTextIfChanged(el.date, now.getFullYear() + '年' + (now.getMonth() + 1) + '月' + now.getDate() + '日 · ' + wk);

    settings.items.forEach(function (it, i) {
      const art = el.panelList.children[i];
      if (!art) return;
      const t = rt.timers[it.id] || { remaining: 0, total: 1 };
      art.classList.toggle('off', !it.enabled);
      setTextIfChanged($('[data-role="countdown"]', art), it.enabled ? fmt(t.remaining) : '--:--');
      const ratio = t.total > 0 ? clamp(t.remaining / t.total, 0, 1) : 0;
      $('[data-role="ring"]', art).style.strokeDashoffset = String(RING_C * (1 - ratio));
      const n = (stats.counts && stats.counts[it.id]) || 0;
      setTextIfChanged($('[data-role="count"]', art), String(n));
      $('[data-role="bar"]', art).style.width = Math.min(100, (n / (it.goal || 8)) * 100) + '%';
    });

    setTextIfChanged(el.btnToggle, rt.running ? '⏸ 暂停计时' : '▶ 继续计时');
    el.btnToggle.classList.toggle('primary', rt.running);

    if (!rt.alertId) {
      const anyOn = settings.items.some(function (it) { return it.enabled; });
      if (rt.sleeping) setCaption('<b>电脑睡眠 / 息屏中</b> · 计时已自动暂停');
      else if (!anyOn) setCaption('所有提醒都关掉了');
      else if (!rt.running) setCaption('<b>计时已暂停</b>');
    }
    updateTitle();
  }

  /* ---------------------------------------------------------- 主循环 */
  let last = Date.now();
  function tick() {
    const now = Date.now();
    let dt = (now - last) / 1000;
    last = now;
    if (dt < 0) dt = 0;

    /* 两次 tick 之间隔了很久 —— 电脑睡过 / 息屏过，这段时间不计入倒计时 */
    if (dt > 30) {
      if (!rt.sleeping) { gapPause = true; setSleepPause(true, dt * 1000); }
      dt = 0;
    } else if (rt.sleeping && gapPause) {
      /* 时间又正常流动了，说明机器已经醒着（这条只对「推测出来的暂停」生效） */
      gapPause = false;
      setSleepPause(false);
    }

    if (rt.running && !rt.sleeping && !rt.alertId) {
      for (let i = 0; i < settings.items.length; i++) {
        const it = settings.items[i];
        if (!it.enabled) continue;
        const t = rt.timers[it.id];
        if (!t) continue;
        t.remaining -= dt;
        if (t.remaining <= 0) {
          t.remaining = 0;
          fire(it.id);
          break;
        }
      }
    }
    if (almanacDate !== todayKey()) renderAlmanac();   // 跨天刷新黄历
    /* 跨天了：日记页「今天」那张卡片要跟着换日子，正开着就重排一次 */
    if (diaryDayKey !== todayKey()) {
      diaryDayKey = todayKey();
      diaryEditKey = '';
      if (ui.tab === 'diary') renderDiary();
    }
    /* 逾期是「截止时间的性质」，不由用户点没点那个弹窗决定，也不该被「正在显示的提醒」挡住：
       每轮 tick 都扫一遍，到点了还没完成的就记一笔（同一个截止时间只记一次，重启也不会重复记）。 */
    const sweptM = sweepLate(memos);
    const sweptT = sweepLate(todos);
    if (sweptM || sweptT) {
      saveTodoStore();
      if (sweptM) renderMemos();
      if (sweptT) renderTodos();
    }
    /* 待办到点检查：跟循环提醒各自独立（待办是「具体某个时刻」，
       约了几点就是几点）；但睡眠 / 锁屏期间不弹 —— 人不在电脑前，弹了也是白弹，
       解锁回来第一轮 tick 自然会抓到（超过 12 小时的会按既有宽限规则不再打扰）。 */
    if (!rt.alertId && !rt.sleeping) {
      checkTodoDue();
      checkMemoDue();
      /* 待办到点时如果正开着列表，顺手刷新一下「还有多久 / 已过期」。
         只做轻量文本刷新，不整表重建 —— 整表重建会把鼠标下的 :hover 重置，看着像在闪。 */
      if (todoViewOpen()) refreshTodoTimes();
    } else {
      /* 弹窗正开着：顺手刷新「还有 N 条也到点了」—— 期间又有新的到点，数字要跟着变 */
      updateAlertMore();
    }
    /* 窗口看不见的时候不碰 DOM：倒计时照常算、到点照样弹提醒，
       但没必要每 250ms 去改一堆元素的文本和宽度。 */
    /* 省电模式（rAF 已停）时，靠这个 1 秒一次的 tick 把画面推进一格：时钟照走、角色慢动作，
       但没有任何 rAF 排队 —— 真正省下那 150% 的就是这里。 */
    if (!animRunning) { try { stage.frame(Date.now()); } catch (e) { } }
    /* 省电时也要刷新「时钟 / 日期 / 倒计时」这几处文本，否则看着像卡死 */
    render();
  }

  function todoViewOpen() {
    return ui.tab === 'todo' && el.pageTodo && !el.pageTodo.hidden;
  }

  /* ------------------------------------------------- 空闲时把开销压到最低
     收进托盘后实测仍占近两个核心，原因就是隐藏时动画和 DOM 刷新全在跑。
     这里在窗口不可见时：停掉画布 rAF、把计时器降到 1 秒、暂停 CSS 动画。
     倒计时用 Date.now() 差值推进，所以降频不影响准点，最多晚 1 秒。 */
  let rafId = 0;
  let animRunning = false;      // 初始为 false，交给 startAnim() 真正拉起来
  let tickTimer = 0;
  let tickMs = 250;

  /* 角色和背景统一按 30fps 更新；仍用 rAF 对齐显示器，动画时间按真实经过时间推进。 */
  let FRAME_MS = 1000 / 30;   // 前台 30fps（与原来一致，rAF 对齐垂直同步所以顺滑），省电模式 1fps
  let lastFrameAt = 0;

  function loop(now) {
    if (!animRunning) return;
    rafId = requestAnimationFrame(loop);
    if (now - lastFrameAt < FRAME_MS - 1) return;
    lastFrameAt = now;
    drawDecor(now);
    stage.frame(now);
    if (!el.overlay.hidden) alertStage.frame(now);
  }

  function startAnim() {
    if (animRunning) return;
    animRunning = true;
    decorLastAt = 0;
    if (cachedGrid) cachedGrid.lastAt = 0;
    lastFrameAt = 0;
    rafId = requestAnimationFrame(loop);
  }

  function stopAnim() {
    animRunning = false;
    if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
  }

  function setTickRate(ms) {
    if (tickMs === ms && tickTimer) return;
    tickMs = ms;
    if (tickTimer) clearInterval(tickTimer);
    tickTimer = setInterval(tick, ms);
  }

  /* 人切走去用别的程序（失焦 1.5 秒）就进省电模式 —— 画面没人在看时不该持续合成。
     延迟 1.5 秒是为了点一下再切回来时不闪。倒计时按 Date.now 算，降频不影响准点。 */
  function applyVisibility(visible) {
    document.body.classList.toggle('anim-off', !visible);
    if (visible === animRunning) return;
    if (visible) {
      FRAME_MS = 1000 / 30;
      last = Date.now();
      setTickRate(250);
      startAnim();
      render();
    } else {
      /* 省电模式：**降帧**而不是停循环。
         以前这里 stopAnim() 把 rAF 整个停了 —— 时钟和画面正是靠它推进的，
         结果用户切去别的程序再回来看，界面像冻住、连时间都不动。
         现在：1 帧/秒 + 计时器 1 秒 + 关掉 CSS 动画，照样能把占用压到个位数。 */
      FRAME_MS = 1000;
      setTickRate(1000);
      stopAnim();
    }
  }

  /* ---------------------------------------------------------- 事件绑定 */
  function bindPanelList() {
    /* 面板是动态生成的，事件用委托接 */
    bindTodoSoundBtn();
    el.panelList.addEventListener('click', function (e) {
      const art = e.target.closest ? e.target.closest('.panel') : null;
      if (!art) return;
      const id = art.dataset.id;
      const minBtn = e.target.closest ? e.target.closest('.mini') : null;
      if (minBtn) {
        setItemMinutes(id, +minBtn.dataset.min);
        render();
        return;
      }
      const roleEl = e.target.closest ? e.target.closest('[data-role]') : null;
      if (!roleEl) return;
      const role = roleEl.dataset.role;
      const it = itemById(id);
      if (role === 'reset') {
        resetTimer(id);
        Sound.click();
        if (it) setCaption('<b>' + it.name + '</b> 计时已重新开始');
        render();
      } else if (role === 'skip') {
        fire(id);
      } else if (role === 'edit') {
        openItemModal(id);
      } else if (role === 'del') {
        deleteItem(id);
      } else if (role === 'sound') {
        pickItemSound(id);
      }
    });

    el.panelList.addEventListener('change', function (e) {
      const art = e.target.closest ? e.target.closest('.panel') : null;
      if (!art) return;
      const id = art.dataset.id;
      const it = itemById(id);
      if (!it) return;
      const role = e.target.dataset ? e.target.dataset.role : '';
      if (role === 'enable') {
        it.enabled = e.target.checked;
        saveSettings();
        Sound.click();
        render();
        pushState();
      } else if (role === 'minutes') {
        setItemMinutes(id, +e.target.value);
        e.target.value = it.minutes;
        render();
      } else if (role === 'goal') {
        it.goal = clamp(Math.round(+e.target.value) || 8, 1, 99);
        e.target.value = it.goal;
        saveSettings();
        render();
      }
    });

    /* 目标次数用输入框，边打边存 */
    el.panelList.addEventListener('input', function (e) {
      if (!e.target.dataset || e.target.dataset.role !== 'goal') return;
      const art = e.target.closest ? e.target.closest('.panel') : null;
      if (!art) return;
      const it = itemById(art.dataset.id);
      if (!it) return;
      const v = clamp(Math.round(+e.target.value) || 8, 1, 99);
      it.goal = v;
      saveSettings();
      const n = (stats.counts && stats.counts[it.id]) || 0;
      $('[data-role="bar"]', art).style.width = Math.min(100, (n / v) * 100) + '%';
    });
  }

  /* ------------------------------------------------------------ 护眼模式
     色温是显卡驱动的全局状态，程序重启 / 休眠唤醒后可能被系统复位，
     所以真正的状态放在主进程，页面只把 eyeCareGet() 的结果画出来。
     主界面一个开关、设置页一个开关一个滑杆，三处都跟着主进程走。

     滑杆要防抖：拖一下会连续触发 input，每次都去 spawn 一个 PowerShell
     改伽马表又慢又费，所以「档位文字」立刻更新、「真正去改色温」等松手。
     （改色温一律按「打开」处理 —— 拖了就是想看效果，不该拖了没反应。） */
  let eyeCareMsgTimer = null;
  let eyeKTimer = null;
  let eyeKPending = 0;

  function eyeCareMsg(txt, bad) {
    if (eyeCareMsgTimer) { clearTimeout(eyeCareMsgTimer); eyeCareMsgTimer = null; }
    if (el.eyeCareMsg) {
      el.eyeCareMsg.hidden = !txt;
      el.eyeCareMsg.textContent = txt || '';
      el.eyeCareMsg.className = 'psr-label' + (bad ? ' bad' : '');
    }
    if (el.eyeErr) {
      /* 出错时设置页也要说一声，否则在设置页拖滑杆的人不知道为什么没反应 */
      el.eyeErr.hidden = !bad;
      el.eyeErr.textContent = bad ? txt : '';
    }
    if (txt && !bad) {
      eyeCareMsgTimer = setTimeout(function () { if (el.eyeCareMsg) el.eyeCareMsg.hidden = true; }, 3200);
    }
  }

  function paintEyeCare(st, justToggled) {
    st = st || {};
    const on = !!st.on;
    const k = st.kelvin || 4500;
    [el.chkEyeCare, el.chkEyeSet].forEach(function (c) { if (c) c.checked = on; });
    if (el.eyeK) {
      if (+el.eyeK.value !== k) el.eyeK.value = k;
      el.eyeK.disabled = !!st.busy;
    }
    if (el.eyeKOut) el.eyeKOut.textContent = k + 'K';
    /* 「退出程序时把色温还原」：缺省（老配置没这个字段）按勾上处理，和以前行为一致 */
    if (el.chkEyeQuitRestore) el.chkEyeQuitRestore.checked = (st.restoreOnQuit !== false);
    if (st.error) eyeCareMsg(st.error, true);
    else if (st.busy) eyeCareMsg('正在设置…', false);
    else if (on && justToggled) {
      eyeCareMsg('已调暖到 ' + k + 'K' + (st.applied > 1 ? '（' + st.applied + ' 台显示器）' : ''), false);
    } else eyeCareMsg('', false);
  }

  /* 统一的入口：主界面开关、设置页开关、滑杆都走这里 */
  function eyeCareRequest(on, kelvin, srcEl) {
    if (!native || !native.eyeCareSet) { if (srcEl) srcEl.checked = false; return; }
    const back = function () { if (srcEl) srcEl.disabled = false; };
    if (srcEl) srcEl.disabled = true;
    const p = (kelvin === undefined || kelvin === null)
      ? native.eyeCareSet(on)
      : native.eyeCareSetKelvin(kelvin);
    p.then(function (st) {
      back();
      paintEyeCare(st, !!on);
    }).catch(function () {
      back();
      if (srcEl && srcEl.type === 'checkbox') srcEl.checked = !on;
      paintEyeCare({ on: false, error: '设置失败，没能改屏幕色温' }, false);
    });
  }

  function bindAll() {
    bindPanelList();

    el.btnToggle.addEventListener('click', function () {
      rt.running = !rt.running;
      Sound.click();
      setCaption(rt.running ? '计时已继续' : '<b>计时已暂停</b>');
      pushState();
      render();
    });

    el.btnResetAll.addEventListener('click', function () {
      resetAll();
      Sound.click();
      setCaption('全部重置完毕 · 重新开始计时');
    });

    el.btnAddItem.addEventListener('click', function () { Sound.click(); openItemModal(null); });

    if (el.tbMin) el.tbMin.addEventListener('click', function () { if (native) native.minimize(); });
    if (el.tbTray) el.tbTray.addEventListener('click', function () { if (native) native.hideToTray(); });
    if (el.tbClose) el.tbClose.addEventListener('click', function () { if (native) native.hideToTray(); });

    if (el.btnTray) {
      el.btnTray.addEventListener('click', function () {
        Sound.click();
        if (native) native.hideToTray();
      });
    }

    /* 手动拖窗：主界面只拖自绘标题栏（桌面宠物是独立窗口，自己在 pet.js 里拖） */
    if (native && native.dragStart) {
      let dragging = false;
      let downX = 0, downY = 0, moved = 0;

      document.addEventListener('pointerdown', function (e) {
        if (e.button !== 0) return;
        const t = e.target;
        const onButton = t && t.closest && t.closest('.pb-close, .tb-btn, .btn, .mini, .icon-btn, button, input, label, .sc-row, .tab-btn, select');
        const inTitlebar = t && t.closest && t.closest('.titlebar');
        if (!inTitlebar || onButton) return;

        dragging = true;
        moved = 0;
        downX = e.screenX; downY = e.screenY;
        try { document.body.setPointerCapture(e.pointerId); } catch (err) { }

        native.dragStart({ x: downX, y: downY });
        e.preventDefault();
      });

      document.addEventListener('pointermove', function (e) {
        if (!dragging) return;
        moved = Math.max(moved, Math.abs(e.screenX - downX) + Math.abs(e.screenY - downY));
        if (moved > 6) native.dragMove({ x: e.screenX, y: e.screenY });
      });

      const stopDrag = function (e) {
        if (!dragging) return;
        dragging = false;
        try { document.body.releasePointerCapture(e.pointerId); } catch (err) { }
        native.dragEnd();
      };
      document.addEventListener('pointerup', stopDrag);
      document.addEventListener('pointercancel', stopDrag);
    }

    /* 十二时辰弹层 */
    el.scClose.addEventListener('click', closeShichen);
    el.scOverlay.addEventListener('click', function (e) { if (e.target === el.scOverlay) closeShichen(); });

    /* 添加 / 编辑弹层 */
    el.itSave.addEventListener('click', saveItemModal);
    el.itCancel.addEventListener('click', closeItemModal);
    el.itClose.addEventListener('click', closeItemModal);
    el.itemOverlay.addEventListener('click', function (e) { if (e.target === el.itemOverlay) closeItemModal(); });
    el.itName.addEventListener('keydown', function (e) { if (e.key === 'Enter') saveItemModal(); });
    el.itMinutes.addEventListener('keydown', function (e) { if (e.key === 'Enter') saveItemModal(); });

    el.chkSound.addEventListener('change', function (e) {
      settings.sound = e.target.checked;
      saveSettings();
      /* 音效播放器在 pet-draw.js 里（桌面宠物窗共用），开关要同步过去 */
      PETDRAW.setSoundOn(settings.sound);
      if (native && native.setSound) native.setSound(settings.sound);
      if (settings.sound) Sound.click();
    });

    /* 提醒音乐：语音播报结束后 3 秒开始放，放完就停（不循环）。
       默认放打包进来的 assets/music.mp3；在设置里可以换成自己的音乐文件。 */
    if (el.chkMusic) {
      el.chkMusic.addEventListener('change', function (e) {
        settings.music = e.target.checked;
        saveSettings();
        if (!settings.music) stopAlertMusic();
        setCaption(settings.music ? '提醒时会跟着放一段音乐' : '提醒时不再放音乐（语音播报照旧）');
      });
    }

    /* 设置里「选择音乐文件」：挑一个自己的音乐当提醒音 */
    if (el.btnPickMusic) {
      el.btnPickMusic.addEventListener('click', async function () {
        let p = '';
        try { p = (native && native.pickMusic) ? await native.pickMusic() : ''; } catch (e) { p = ''; }
        if (!p) return;                 // 用户取消，什么都不改
        setMusicSrc(p);
      });
    }
    if (el.btnResetMusic) {
      el.btnResetMusic.addEventListener('click', function () {
        if (!settings.musicSrc) { setCaption('现在用的就是自带音乐'); return; }
        setMusicSrc('');
      });
    }

    el.chkSpeech.addEventListener('change', function (e) {
      settings.speech = e.target.checked;
      saveSettings();
      if (settings.speech) speak('语音播报已开启');
    });

    el.chkNotify.addEventListener('change', function (e) {
      if (e.target.checked) askNotify();
    });

    if (el.petSizeSeg) {
      el.petSizeSeg.addEventListener('click', function (e) {
        const b = e.target.closest ? e.target.closest('button[data-size]') : null;
        if (b) choosePetSize(b.dataset.size);
      });
    }

    /* 待办优先级：点哪档亮哪档（保存时按亮着的那档写进 prio） */
    if (el.tdPrio) {
      el.tdPrio.addEventListener('click', function (e) {
        const b = e.target.closest ? e.target.closest('button[data-prio]') : null;
        if (!b) return;
        paintTodoPrio(b.dataset.prio);
        Sound.click();
      });
    }

    /* 重复：下拉切换时把对应的子行显出来；每周/每月那两行自己点一下就更新提示 */
    if (el.tdRepeat) {
      el.tdRepeat.addEventListener('change', function () {
        const kind = el.tdRepeat.value;
        if (el.tdWeekRow) el.tdWeekRow.hidden = kind !== 'weekly';
        if (el.tdMonthRow) el.tdMonthRow.hidden = kind !== 'monthly';
        if (el.tdEveryRow) el.tdEveryRow.hidden = kind !== 'every';
        if (kind === 'every' && el.tdEveryDays && !(+el.tdEveryDays.value > 0)) el.tdEveryDays.value = '30';
        if (kind === 'weekly' && el.tdWeekDays) {
          /* 刚切到每周：先按当前选的日期勾一天，别让用户面对一个空选择 */
          const anyOn = el.tdWeekDays.querySelector('button.on');
          if (!anyOn) {
            const btn = el.tdWeekDays.querySelector('button[data-dow="' + isoDow(pickedDueDate()) + '"]');
            if (btn) btn.classList.add('on');
          }
        }
        updateRepeatHint(pickedDueDate());
        Sound.click();
      });
    }
    if (el.tdWeekDays) {
      el.tdWeekDays.addEventListener('click', function (e) {
        const b = e.target.closest ? e.target.closest('button[data-dow]') : null;
        if (!b) return;
        b.classList.toggle('on');
        updateRepeatHint(pickedDueDate());
        Sound.click();
      });
    }
    if (el.tdMonthMode) {
      el.tdMonthMode.addEventListener('click', function (e) {
        const b = e.target.closest ? e.target.closest('button[data-mode]') : null;
        if (!b) return;
        const btns = el.tdMonthMode.querySelectorAll('button[data-mode]');
        for (let i = 0; i < btns.length; i++) btns[i].classList.toggle('on', btns[i] === b);
        if (el.tdMonthDay) el.tdMonthDay.hidden = (b.dataset.mode === 'last');
        updateRepeatHint(pickedDueDate());
        Sound.click();
      });
    }
    if (el.tdMonthDay) {
      el.tdMonthDay.addEventListener('change', function () { updateRepeatHint(pickedDueDate()); });
    }
    /* 「每隔几天」那个数字框：边打边更新提示；失焦/回车时把越界值和空值收一下 */
    if (el.tdEveryDays) {
      const syncEveryDays = function () {
        const n = everyDaysVal();
        el.tdEveryDays.value = String(n);
        updateRepeatHint(pickedDueDate());
      };
      el.tdEveryDays.addEventListener('input', function () { updateRepeatHint(pickedDueDate()); });
      el.tdEveryDays.addEventListener('change', syncEveryDays);
      el.tdEveryDays.addEventListener('blur', syncEveryDays);
    }
    /* 改了日期，重复提示里的「每年 X 月 X 日」要跟着变 */
    if (el.tdDate) {
      el.tdDate.addEventListener('change', function () {
        updateRepeatHint(pickedDueDate());
        if (el.tdRepeat && el.tdRepeat.value === 'monthly' && el.tdMonthDay) {
          el.tdMonthDay.value = String(pickedDueDate().getDate());
          updateRepeatHint(pickedDueDate());
        }
      });
    }
    /* 改了时间也要跟着变：「每隔 N 天」的提示里写着下一次的具体时刻 */
    if (el.tdTime) {
      el.tdTime.addEventListener('change', function () { updateRepeatHint(pickedDueDate()); });
      el.tdTime.addEventListener('input', function () { updateRepeatHint(pickedDueDate()); });
    }

    if (el.skinSel) {
      el.skinSel.addEventListener('change', function () {
        settings.skin = el.skinSel.value || '__default';
        saveSettings();
        Sound.click();
        SKINPICK.loadSkin(settings.skin);
        if (native && native.skinChanged) native.skinChanged(settings.skin);
      });
    }

    el.alertDone.addEventListener('click', completeAlert);
    el.alertSnooze.addEventListener('click', snoozeAlert);
    /* 「逐条看」：退出合并弹窗、不勾完成，把这一批排进队列，tick 会一条条弹 */
    if (el.alertOneByOne) {
      el.alertOneByOne.addEventListener('click', function () {
        const ids = alertMulti ? alertMulti.slice() : [];
        todoSeqQueue = ids;
        closeAlert();
        setCaption('还有 ' + ids.length + ' 条待办，逐条看吧');
      });
    }
    if (el.alertAck) el.alertAck.addEventListener('click', ackAlert);
    el.alertClose.addEventListener('click', snoozeAlert);
    /* ⚠️ 提醒弹窗【只能靠按钮关掉】：以前点弹窗外面（背景）也会当成「稍后再说」把它关掉，
       用户明确要求改成「必须点按钮」—— 所以这里不再监听背景点击了。
       能关掉它的只有三个按钮：我喝了/我休息了、5 分钟后再说、右上角 ✕（也是稍后）。
       其它弹层（添加事项、十二时辰、日记编辑）不在此列，点外面照旧关。 */

    /* 主进程发来的指令 */
    if (native) {
      if (native.onTrayAlert) native.onTrayAlert(function (id) { if (itemById(id)) fire(id); });
      if (native.onTrayToggle) native.onTrayToggle(function () { el.btnToggle.click(); });
      if (native.onSetInterval) {
        native.onSetInterval(function (d) {
          if (!d || !itemById(d.id)) return;
          setItemMinutes(d.id, d.minutes);
          render();
          Sound.click();
          const it = itemById(d.id);
          if (it) setCaption('<b>' + it.name + '</b>间隔已设为 ' + it.minutes + ' 分钟');
        });
      }
      if (native.onSetPetSize) {
        native.onSetPetSize(function (name) {
          if (PET_SIZE_KEYS.indexOf(name) < 0) return;
          settings.petSize = name;
          saveSettings();
          updatePetSizeUI();
          /* 从托盘菜单 / 宠物右键菜单改大小走的是这条路，之前漏了这一步，
             窗口缩了但小鸡那块还是旧尺寸，看起来像「改了没用」。 */
          setTimeout(function () { fitApp(); stage.resize(); }, 120);
        });
      }
      if (native.onShowShichen) native.onShowShichen(function () { openShichen(); });
      if (native.onAddItem) native.onAddItem(function () { openItemModal(null); });
      if (native.onPower) {
        native.onPower(function (kind) {
          if (kind === 'suspend' || kind === 'lock') {
            gapPause = false;          // 电源事件为准，不再靠时间跳变推测
            setSleepPause(true);
          } else if (kind === 'resume' || kind === 'unlock') {
            gapPause = false;
            setSleepPause(false);
          }
        });
      }
      /* 开机时电脑就已经锁着屏的话，lock-screen 事件永远不会来（会话从未解锁过），
         主进程的广播也可能没人收 —— 启动时主动问一次，锁着就立刻进入暂停。
         注意 getLockState 是 invoke 的 Promise，必须 await 真值；
         v4.8.10 曾直接判 Promise（永真），导致每次启动都误入睡眠暂停，倒计时冻死。 */
      if (native.getLockState) {
        try {
          native.getLockState().then(function (locked) {
            if (locked) { gapPause = false; setSleepPause(true); }
          }).catch(function () { });
        } catch (e) { }
      }
    }

    document.addEventListener('keydown', function (e) {
      const k = (e.key || '').toLowerCase();
      if (k === 'escape') {
        if (!el.itemOverlay.hidden) { closeItemModal(); return; }
        if (!el.scOverlay.hidden) { closeShichen(); return; }
        /* 提醒弹窗不吃 Esc：用户要求「必须点按钮」才能关（按 Esc 一律忽略） */
        if (rt.alertId) return;
      }
      if (e.target && /INPUT|TEXTAREA/.test(e.target.tagName)) return;
      if (e.code === 'Space') {
        e.preventDefault();
        el.btnToggle.click();
      } else if (k === 'w') {
        const it = itemById('water') || settings.items[0];
        if (it) fire(it.id);
      } else if (k === 'r') {
        const it = itemById('rest') || settings.items[1];
        if (it) fire(it.id);
      } else if (k === 't') {
        openShichen();
      }
    });

    const unlock = function () { Sound.ensure(); document.removeEventListener('pointerdown', unlock); };
    document.addEventListener('pointerdown', unlock);

    /* 窗口可见性：主进程显式通知 + 网页自身的 visibilitychange 双保险 */
    if (native && native.onWinVisible) native.onWinVisible(applyVisibility);
    /* 右键菜单 / 托盘菜单里换形象 */
    if (native && native.onSetSkin) {
      native.onSetSkin(function (id) {
        settings.skin = id || '__default';
        saveSettings();
        if (el.skinSel) el.skinSel.value = settings.skin;
        SKINPICK.loadSkin(settings.skin);
      });
    }
    /* 托盘 / 桌面宠物右键菜单里的入口 */
    if (native && native.onShowTodo) native.onShowTodo(function () { showWindowSelf(); openTab('todo'); });
    if (native && native.onShowDiary) native.onShowDiary(function () { showWindowSelf(); openTab('diary'); });
    if (native && native.onShowSettings) native.onShowSettings(function () { showWindowSelf(); openTab('settings'); });
    if (native && native.onShowArxiv) native.onShowArxiv(function () { showWindowSelf(); openTab('arxiv'); });
    /* 屏幕缩放变化（换屏 / 改系统缩放）：主进程已经把窗口尺寸改好了，
       这里只需要按新的 k 重排内容 */
    uiScale.attach(function () { fitApp(); });
    document.addEventListener('visibilitychange', function () {
      applyVisibility(!document.hidden);
    });

    /* 备忘 / 待办 / 日记 / 设置 / 桌面宠物 / 软件更新（更新只挂设置页，主界面与待办页不动） */
    bindTodoPage();    bindDiaryPage();
    bindSettings();
    bindDesktopPet();
    bindUpdate();
    bindMoyu();
    bindSettingsNav();
  }

  /* ---------------------------------------------------------- 启动 */
  function init() {
    loadStore();
    loadTodoStore();
    loadCats();                      // 分类表（待办和备忘共用）
    loadDiary();
    loadUiPrefs();
    el.chkSound.checked = settings.sound;
    if (el.chkMusic) el.chkMusic.checked = settings.music;
    applyMusicSrc();                 // 按设置把提醒音乐装好（自选文件 or 自带）
    el.chkSpeech.checked = settings.speech;
    settings.items.forEach(function (it) { ensureTimer(it); });
    if ('Notification' in window && Notification.permission === 'granted') el.chkNotify.checked = true;
    if (native && el.btnTray) el.btnTray.hidden = false;
    if (native && el.petSizeRow) el.petSizeRow.hidden = false;
    if (native && el.petTopRow) el.petTopRow.hidden = false;
    if (native && el.desktopPetRow) el.desktopPetRow.hidden = false;
    if (el.chkDesktopPet) el.chkDesktopPet.checked = !!settings.petOn;
    if (el.chkPetTop) el.chkPetTop.checked = !!settings.petTop;
    if (el.chkDesktopCal) el.chkDesktopCal.checked = !!settings.calOn;
    /* 待办清单也给桌面日历一份（日历窗可能马上就会来要） */
    pushCalTodos();
    pushCalStyle();
    paintCalStyle();
    if (native && el.chkCalSet) el.chkCalSet.checked = !!settings.calOn;
    /* 护眼模式的开关状态和色温都在主进程，问它要一次；
       查到「没生效」时也要如实显示（不然用户以为开着，一直等护眼效果） */
    if (native && native.eyeCareGet) {
      native.eyeCareGet().then(function (st) {
        paintEyeCare(st, false);
      }).catch(function () { });
    }
    updatePetSizeUI();
    if (native && native.setPetSize) native.setPetSize(settings.petSize);
    /* 桌宠气泡显示时长：默认 3 秒，这里把存下来的值推给主进程并同步下拉框 */
    if (el.petBubbleRow) el.petBubbleRow.hidden = !native;
    if (el.petBubbleSel) {
      el.petBubbleSel.value = String(settings.bubbleSec || 3);
      el.petBubbleSel.addEventListener('change', function () {
        settings.bubbleSec = Math.max(1, Math.min(60, Math.round(+el.petBubbleSel.value) || 3));
        el.petBubbleSel.value = String(settings.bubbleSec);
        saveSettings();
        pushState();
        if (native && native.setPetBubbleSec) native.setPetBubbleSec(settings.bubbleSec);
        setCaption('桌宠气泡显示时长：' + settings.bubbleSec + ' 秒');
      });
    }
    if (native && native.setPetBubbleSec) native.setPetBubbleSec(settings.bubbleSec || 3);

    /* 皮肤：列出可选形象，并载入上次选的那个 */
    initSkin();

    /* 科研动态：界面先挂好，状态由主进程推过来（没起来就静默降级） */
    try {
      if (ARXIVUI) ARXIVUI.init(native, {});
    } catch (e) { /* 科研动态挂了也不能连累主界面 */ }

    bindAll();
    /* 开机先扫一遍逾期：程序没开着的那段时间里错过的截止时间也算数
       （同一个截止时间只记一次，所以反复启动不会把次数越滚越大）。
       搁置太久的老账不翻（见 sweepLateOnBoot）。 */
    const sweptOnBootM = sweepLateOnBoot(memos);
    const sweptOnBootT = sweepLateOnBoot(todos);
    if (sweptOnBootM || sweptOnBootT) saveTodoStore();
    renderPanels();
    renderMemos();
    renderTodos();
    renderCatManage();
    renderDiary();
    applyDiaryFont();
    updateDiaryQuote();
    openTab(ui.tab);          // 恢复上次看的页面（默认主界面）
    pushState();
    render();
    /* 先按当前（本地推算的）缩放排一次，避免出现「第一帧字很小」的闪动 */
    uiScale.sync();
    fitApp();
    /* 再向主进程要权威的缩放/基准缩放：拿到后重排一次 */
    if (native && native.getUiScale) {
      native.getUiScale().then(function (info) {
        uiScale.set(info);
        fitApp();
      }).catch(function () { });
    }
    setTimeout(fitApp, 60);
    setTimeout(capPanelList, 140);   // 等字体和布局稳定后再量一次

    last = Date.now();
    setTickRate(250);
    startAnim();
    renderAlmanac();
    setCaption('待机中 · 到点会提醒你');
    applyVisibility(!document.hidden);   // 启动时按当前可见性定档
    /* 程序没开的时候错过的待办，这里补提醒一次 */
    catchUpTodos();
    /* 桌面宠物状态以主进程为准（它可能被托盘菜单改过） */
    if (native && native.getPetOn) {
      native.getPetOn().then(function (on) {
        if (el.chkDesktopPet) el.chkDesktopPet.checked = !!on;
        settings.petOn = !!on;
      }).catch(function () { });
    }
    /* 桌面日历同理 */
    if (native && native.getCalOn) {
      native.getCalOn().then(function (on) {
        if (el.chkDesktopCal) el.chkDesktopCal.checked = !!on;
        if (el.chkCalSet) el.chkCalSet.checked = !!on;
        settings.calOn = !!on;
      }).catch(function () { });
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
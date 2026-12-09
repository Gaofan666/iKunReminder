/* =========================================================================
   打字猫模式（KuroCat 2D 引擎）的宠物窗胶水脚本
   -------------------------------------------------------------------------
   引擎本体是 vendored 的 KuroCat 2D 渲染引擎（MIT，见 kurocat/LICENSE-KuroCat.txt），
   通过 kurocat/kurocat-engine.js 以全局对象 KuroCat2D 暴露。
   它对宿主的全部要求就是一个输入事件流（keyDown/keyUp/mouseDown/mouseUp/
   mouseMove/mouseWheel），由主进程的全局键鼠钩子（uiohook-napi）产生、
   pet-preload 转发到这里 —— 复刻 KuroCat main.ts 里 2D 引擎的消费逻辑。
   ========================================================================= */
(function () {
  'use strict';

  var bridge = window.kunkunPetWindow;
  if (!bridge || !window.KuroCat2D) return;

  var K2D = window.KuroCat2D;
  var canvas = null;
  var engine = null;
  var active = false;
  var soundOn = true;
  var privacy = false;
  var started = false;
  /* 自检探针：--diag-typecat 从宠物窗里读这两个 */
  window.__kuroDiag = { received: 0 };

  /* 换猫动画（v4.8.3）：不用 CSS 类（样式表注入在部分环境会哑），
     直接用 Web Animations API（element.animate），Chromium 原生支持必生效。
     缩小消失 → poof 星星爆开 → 新猫带回弹地弹出来。 */
  var breed = 'black';                 // 当前猫种（引擎还没建时先记住，enter() 里套用）
  var swapTimer1 = null;
  function applyBreed(b) {
    if (engine && typeof engine.setCatAppearance === 'function') {
      try { engine.setCatAppearance(b); } catch (e) { }
    }
  }
  function poof() {
    try {
      var host = document.getElementById('kuro-poof');
      if (!host) {
        host = document.createElement('div');
        host.id = 'kuro-poof';
        host.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:50';
        document.body.appendChild(host);
      }
      host.innerHTML = '';
      var cx = host.clientWidth / 2, cy = host.clientHeight / 2;
      for (var i = 0; i < 8; i++) {
        var ang = Math.PI * 2 * i / 8 + Math.random() * 0.6;
        var dist = 44 + Math.random() * 64;
        var size = 5 + Math.random() * 7;
        var p = document.createElement('div');
        p.style.cssText = 'position:absolute;left:' + (cx - size / 2) + 'px;top:' + (cy - size / 2) + 'px;width:' + size + 'px;height:' + size + 'px;border-radius:50%;background:#ffe9a8;box-shadow:0 0 8px 2px rgba(255,220,120,.85)';
        host.appendChild(p);
        p.animate([
          { transform: 'translate(0,0) scale(1)', opacity: 1 },
          { transform: 'translate(' + (Math.cos(ang) * dist).toFixed(0) + 'px,' + (Math.sin(ang) * dist).toFixed(0) + 'px) scale(0.3)', opacity: 0 }
        ], { duration: 420 + Math.random() * 180, easing: 'cubic-bezier(.1,.7,.3,1)', fill: 'forwards' });
      }
      var ring = document.createElement('div');
      ring.style.cssText = 'position:absolute;left:' + (cx - 30) + 'px;top:' + (cy - 30) + 'px;width:60px;height:60px;border-radius:50%;border:3px solid rgba(255,230,150,.9)';
      host.appendChild(ring);
      ring.animate([
        { transform: 'scale(0.2)', opacity: 1 },
        { transform: 'scale(2.4)', opacity: 0 }
      ], { duration: 480, easing: 'ease-out', fill: 'forwards' });
      setTimeout(function () { try { host.innerHTML = ''; } catch (e) { } }, 950);
    } catch (e) { /* 特效失败不影响换猫 */ }
  }
  function swapCatAnimated(b, changed) {
    if (!canvas) { applyBreed(b); return; }
    try {
      clearTimeout(swapTimer1);
      if (canvas.__kuroSwapAnim) { try { canvas.__kuroSwapAnim.cancel(); } catch (e) { } canvas.__kuroSwapAnim = null; }
      canvas.classList.remove('kuro-swap-out'); canvas.classList.remove('kuro-swap-in');
      canvas.__kuroSwapAnim = canvas.animate([
        { transform: 'scale(1) rotate(0deg)', opacity: 1 },
        { transform: 'scale(0.08) rotate(14deg)', opacity: 0 }
      ], { duration: 220, easing: 'ease-in', fill: 'forwards' });
      swapTimer1 = setTimeout(function () {
        if (changed) applyBreed(b);                    // 点同款猫只播动画不改贴图
        poof();
        var a = canvas.animate([
          { transform: 'scale(0.08) rotate(-14deg)', opacity: 0 },
          { transform: 'scale(1.14) rotate(6deg)', opacity: 1, offset: 0.55 },
          { transform: 'scale(0.95) rotate(-2deg)', opacity: 1, offset: 0.8 },
          { transform: 'scale(1) rotate(0deg)', opacity: 1 }
        ], { duration: 520, easing: 'cubic-bezier(.2,1.4,.4,1)', fill: 'forwards' });
        canvas.__kuroSwapAnim = a;
        a.onfinish = function () { try { a.cancel(); } catch (e) { } canvas.__kuroSwapAnim = null; };
      }, 230);
    } catch (e) { applyBreed(b); }
  }
  function setBreed(b) {
    if (b !== 'black' && b !== 'ragdoll' && b !== 'dafeiyu') return;
    var changed = b !== breed;
    breed = b;
    if (engine && active) swapCatAnimated(b, changed);
    else applyBreed(b);
  }

  /* 键盘布局（65 键）与立体声定位，进模式时设一次（老 bundle 没这个导出就跳过） */
  if (typeof K2D.setPanKeyboardLayout === 'function') K2D.setPanKeyboardLayout('65');

  function ensureEngine() {
    if (engine) return true;
    try {
      canvas = document.getElementById('kuro');
      if (!canvas) return false;
      engine = new K2D.KuroCatEngine(canvas);
      engine.keyboardLayout = '65';
      engine.showKeyBubbles = true;
      engine.setPrivacyMode(privacy);
      return true;
    } catch (e) {
      engine = null;
      bridge.typecatStatus && bridge.typecatStatus({ ok: false, error: String(e && e.message || e) });
      return false;
    }
  }

  /* ------------------------------------------------------------ 输入分发
     与 KuroCat main.ts 的 handleKuroInput 等价（只保留 2D 引擎用得到的分支：
     没有钓鱼、AI 伴侣、尾巴挑选、零食模式）。 */
  function handleKuroInput(p) {
    if (!p || !active) return;
    window.__kuroDiag.received++;
    switch (p.kind) {
      case 'keyDown':
        if (soundOn && engine) K2D.catAudio.playKeyDown(p.vk, K2D.computeKeySoundPan(p.vk));
        if (engine) engine.onKeyDown(p.vk, !!p.repeat);
        break;
      case 'keyUp':
        if (soundOn && engine) K2D.catAudio.playKeyUp(p.vk, K2D.computeKeySoundPan(p.vk));
        if (engine) engine.onKeyUp(p.vk);
        break;
      case 'mouseMove':
        if (engine) {
          engine.onGlobalMouseMove(p.nx, p.ny);
          /* 窗口内注视 + 摸猫判定：主进程算好的「光标相对宠物窗 0..1 坐标」。
             不喂这个，引擎 cursorRel 停在默认值，眼睛被局部注视钉死不动。 */
          if (typeof p.relX === 'number' && typeof engine.onWindowCursor === 'function') {
            try { engine.onWindowCursor(p.relX, p.relY, !!p.overCat); } catch (e) { }
          }
        }
        break;
      case 'mouseDown':
        if (soundOn && engine) K2D.catAudio.playMouseDown(p.button);
        if (engine) engine.onMouseDown(p.button, p.point);
        break;
      case 'mouseUp':
        if (soundOn && engine) K2D.catAudio.playMouseUp(p.button);
        if (engine) engine.onMouseUp(p.button);
        break;
      case 'mouseWheel':
        if (engine) engine.onMouseWheel(p.delta);
        break;
      case 'privacyTyping':
        if (engine) engine.onPrivacyTyping();
        break;
    }
  }

  bridge.onKuroInput(handleKuroInput);

  /* ------------------------------------------------------------ 进/出模式 */
  function enter() {
    if (active) return true;
    if (!ensureEngine()) return false;
    active = true;
    started = true;
    if (engine) {
      engine.setPrivacyMode(privacy);
      engine.keyboardLayout = '65';
      if (breed !== 'black' && typeof engine.setCatAppearance === 'function') {
        try { engine.setCatAppearance(breed); } catch (e) { }
      }
      engine.start();                       // 不调 start 引擎不会开始渲染（空画布）
    }
    return true;
  }

  function exit() {
    if (!active) return;
    active = false;
    if (engine) { try { engine.stop(); } catch (e) { } }   // 停掉引擎的画面循环
  }

  function setPrivacy(on) {
    privacy = !!on;
    if (engine) engine.setPrivacyMode(privacy);
  }

  function setSound(on) {
    soundOn = !!on;
    try { K2D.catAudio.setMuted(!soundOn); } catch (e) { }
    try { K2D.catAudio.setTypingSoundEnabled(soundOn); } catch (e) { }
  }

  /* ---------------------------------------------------------- 换猫
     引擎内置猫种：black（黑猫）/ ragdoll（布偶）/ dafeiyu（大飞鱼）。
     applyBreed / swapCatAnimated / setBreed 见文件头部的动画实现。 */

  window.kunkunKuro = {
    enter: enter,
    exit: exit,
    setPrivacy: setPrivacy,
    setSound: setSound,
    setBreed: setBreed,
    getBreed: function () { return breed; },
    isActive: function () { return active; },
    engine: function () { return engine; }        // 自检用（executeJavaScript 在本窗内可拿到实例）
  };

  /* 声音状态在进模式前就可能变，缓存住 */
  setSound(true);
})();

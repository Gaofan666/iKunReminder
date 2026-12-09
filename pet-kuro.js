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
        if (engine) engine.onGlobalMouseMove(p.nx, p.ny);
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
     引擎还没建时（进模式前收到）先记住，enter() 里再套。 */
  var breed = 'black';
  function setBreed(b) {
    if (b !== 'black' && b !== 'ragdoll' && b !== 'dafeiyu') return;
    breed = b;
    if (engine && typeof engine.setCatAppearance === 'function') {
      try { engine.setCatAppearance(b); } catch (e) { }
    }
  }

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

/* 隔离测试：裸 node 环境下 uiohook-napi 能不能收到全局键鼠事件。
   跑 10 秒，统计事件数。用户在此期间正常使用电脑即可。 */
'use strict';
const { uIOhook, EventType } = require('uiohook-napi');
let key = 0, mouse = 0, started = false, startErr = null;

uIOhook.on(EventType.EVENT_KEY_PRESSED, () => key++);
uIOhook.on(EventType.EVENT_MOUSE_MOVED, () => mouse++);
uIOhook.on(EventType.EVENT_MOUSE_PRESSED, () => mouse++);

Promise.resolve(uIOhook.start())
  .then(() => { started = true; console.log('[t+0s] uIOhook.start() resolved'); })
  .catch(e => { startErr = String(e && e.message || e); console.log('[t+0s] start() REJECTED: ' + startErr); });

setTimeout(() => console.log('[t+3s] key=' + key + ' mouse=' + mouse), 3000);
setTimeout(() => console.log('[t+6s] key=' + key + ' mouse=' + mouse), 6000);
setTimeout(() => {
  console.log('[t+10s] FINAL key=' + key + ' mouse=' + mouse + ' started=' + started + ' startErr=' + startErr);
  process.exit(0);
}, 10000);

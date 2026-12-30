// The one door between the page and the computer: ppDesk.call for the native plugins, ppDesk.on for what they report.
'use strict';
const { contextBridge, ipcRenderer, webUtils } = require('electron');
const ears = new Map();
ipcRenderer.on('pp', (e, plugin, event, data) => { for (const f of ears.get(plugin + '.' + event) || []) f(data); });
contextBridge.exposeInMainWorld('ppDesk', {
  info: ipcRenderer.sendSync('pp-info'),
  call: (plugin, method, data) => ipcRenderer.invoke('pp', plugin, method, data),
  on: (plugin, event, f) => { const k = plugin + '.' + event, l = ears.get(k) || []; l.push(f); ears.set(k, l); return () => { const i = l.indexOf(f); if (i >= 0) l.splice(i, 1); }; },
  pathOf: f => { try { return webUtils.getPathForFile(f); } catch { return ''; } }
});

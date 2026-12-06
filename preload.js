const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('devServers', {
  scan: () => ipcRenderer.invoke('servers:scan'),
  stop: (pid) => ipcRenderer.invoke('servers:stop', pid)
});
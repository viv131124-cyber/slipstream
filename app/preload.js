// The only bridge between our pages and the app. Pages get no access to Node or to the computer.
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('host', { send: (t, d) => ipcRenderer.send('page', t, d), ask: (t, d) => ipcRenderer.invoke('ask', t, d), on: (f) => ipcRenderer.on('ov', (_e, t, d) => f(t, d)) });
ipcRenderer.on('ear-port', (e) => window.postMessage('ear-port', '*', e.ports));  // the microphone's direct line to the listener

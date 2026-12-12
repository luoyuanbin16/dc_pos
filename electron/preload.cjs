const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('posApi', {
  load: () => ipcRenderer.invoke('db:load'),
  save: (data) => ipcRenderer.invoke('db:save', data),
  pickImage: () => ipcRenderer.invoke('image:pick'),
  printHtml: (html, options) => ipcRenderer.invoke('print:html', html, options),
  listPrinters: () => ipcRenderer.invoke('print:printers'),
  updateState: () => ipcRenderer.invoke('update:state'),
  checkUpdate: () => ipcRenderer.invoke('update:check'),
  downloadUpdate: () => ipcRenderer.invoke('update:download'),
  installUpdate: () => ipcRenderer.invoke('update:install'),
  openReleasePage: () => ipcRenderer.invoke('update:open-release'),
  onUpdateStatus: (callback) => {
    ipcRenderer.on('update:status', (_event, payload) => callback(payload))
  }
})

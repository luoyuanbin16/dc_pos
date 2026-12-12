const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('posApi', {
  load: () => ipcRenderer.invoke('db:load'),
  save: (data) => ipcRenderer.invoke('db:save', data),
  pickImage: () => ipcRenderer.invoke('image:pick'),
  printHtml: (html, options) => ipcRenderer.invoke('print:html', html, options),
  listPrinters: () => ipcRenderer.invoke('print:printers')
})

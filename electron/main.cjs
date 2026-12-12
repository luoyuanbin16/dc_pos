const { app, BrowserWindow, ipcMain, dialog } = require('electron')
const fs = require('node:fs')
const path = require('node:path')
const { openDatabase, loadData, saveData, closeDatabase, getDatabasePath } = require('./db.cjs')
const { IMAGE_MIME, registerImageProtocol } = require('./image-protocol.cjs')
const updater = require('./updater.cjs')

const isDev = process.argv.includes('--dev')

function imagesDir() {
  return path.join(app.getPath('userData'), 'images')
}

// 程序根目录：打包后为 exe 所在目录，开发运行为项目根目录
function programDir() {
  return app.isPackaged ? path.dirname(app.getPath('exe')) : app.getAppPath()
}

// SQLite 数据文件放在程序根目录（安装版由安装程序保留，卸载不删除）；
// 曾放在 userData 的旧版数据库会自动复制回来。
function resolveDbPath() {
  const target = path.join(programDir(), 'pos-data.sqlite')
  if (fs.existsSync(target)) return target
  const legacy = path.join(app.getPath('userData'), 'pos-data.sqlite')
  if (!fs.existsSync(legacy)) return target
  try {
    fs.mkdirSync(path.dirname(target), { recursive: true })
    fs.copyFileSync(legacy, target)
    console.log('[sqlite] migrated database from', legacy)
  } catch (err) {
    console.error('[sqlite] migrate database failed', err)
  }
  return target
}

function registerIpc() {
  ipcMain.handle('db:load', () => {
    try {
      return loadData()
    } catch (err) {
      console.error('[db:load]', err)
      return null
    }
  })

  ipcMain.handle('db:save', (_event, payload) => {
    try {
      saveData(payload)
      return { ok: true }
    } catch (err) {
      console.error('[db:save]', err)
      return { ok: false, message: err.message }
    }
  })

  ipcMain.handle('print:printers', async (event) => {
    try {
      const printers = await event.sender.getPrintersAsync()
      return {
        ok: true,
        printers: printers.map((p) => ({
          name: p.name,
          displayName: p.displayName || p.name,
          isDefault: Boolean(p.isDefault)
        }))
      }
    } catch (err) {
      return { ok: false, message: err.message, printers: [] }
    }
  })

  ipcMain.handle('print:html', async (_event, html, options = {}) => {
    if (typeof html !== 'string' || !html.trim()) {
      return { ok: false, message: '打印内容为空' }
    }
    const printerName = typeof options.printerName === 'string' ? options.printerName : ''
    const silent = Boolean(options.silent) && Boolean(printerName)
    const printWin = new BrowserWindow({
      width: 380,
      height: 640,
      show: false,
      webPreferences: { sandbox: true, contextIsolation: true }
    })
    try {
      await printWin.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`)
      return await new Promise((resolve) => {
        const timer = setTimeout(() => {
          if (!printWin.isDestroyed()) printWin.destroy()
          resolve({ ok: false, message: '打印超时' })
        }, 60000)
        printWin.webContents.print(
          {
            silent,
            deviceName: printerName || undefined,
            printBackground: true,
            margins: { marginType: 'none' }
          },
          (success, failureReason) => {
            clearTimeout(timer)
            if (!printWin.isDestroyed()) printWin.destroy()
            resolve(success ? { ok: true } : { ok: false, message: failureReason || '已取消打印' })
          }
        )
      })
    } catch (err) {
      if (!printWin.isDestroyed()) printWin.destroy()
      return { ok: false, message: err.message }
    }
  })

  ipcMain.handle('image:pick', async () => {
    try {
      const result = await dialog.showOpenDialog({
        title: '选择菜品图片',
        properties: ['openFile'],
        filters: [{ name: '图片', extensions: ['jpg', 'jpeg', 'png', 'webp', 'gif', 'bmp'] }]
      })
      if (result.canceled || !result.filePaths.length) return { canceled: true }
      const source = result.filePaths[0]
      if (fs.statSync(source).size > 8 * 1024 * 1024) {
        return { ok: false, message: '图片大小不能超过 8MB' }
      }
      let ext = path.extname(source).toLowerCase()
      if (!IMAGE_MIME[ext]) ext = '.png'
      const fileName = `dish_${Date.now()}_${Math.random().toString(36).slice(2, 8)}${ext}`
      const dir = imagesDir()
      fs.mkdirSync(dir, { recursive: true })
      fs.copyFileSync(source, path.join(dir, fileName))
      return { ok: true, fileName }
    } catch (err) {
      return { ok: false, message: err.message }
    }
  })
}

function createWindow() {
  const win = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1120,
    minHeight: 720,
    show: false,
    backgroundColor: '#f4f5f7',
    title: '门店点餐系统',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  })

  win.setMenuBarVisibility(false)
  win.once('ready-to-show', () => win.show())
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))

  if (isDev) {
    win.loadURL('http://127.0.0.1:5173')
    win.webContents.on('before-input-event', (event, input) => {
      if (input.type === 'keyDown' && input.key === 'F12') {
        win.webContents.toggleDevTools()
        event.preventDefault()
      }
    })
  } else {
    win.loadFile(path.join(__dirname, '../dist/index.html'))
  }
}

app.whenReady().then(async () => {
  try {
    await openDatabase(resolveDbPath())
    console.log('[sqlite] database ready:', getDatabasePath())
  } catch (err) {
    console.error('[sqlite] init failed', err)
    dialog.showErrorBox('数据库初始化失败', err.message || String(err))
    app.quit()
    return
  }

  registerIpc()
  registerImageProtocol(app.getPath('userData'))
  updater.register()
  createWindow()

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('will-quit', closeDatabase)

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})

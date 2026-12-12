const { app, ipcMain, shell, BrowserWindow } = require('electron')
const fs = require('node:fs')
const path = require('node:path')
const { detectInstallMode } = require('./install-mode.cjs')
const portableUpdate = require('./portable-update.cjs')

const RELEASES_PAGE = 'https://github.com/luoyuanbin16/dc_pos/releases/latest'

// idle | checking | available | downloading | downloaded | installing | not-available | error | unsupported
const state = {
  status: 'idle',
  mode: 'unknown',
  currentVersion: app.getVersion(),
  version: '',
  notes: '',
  percent: 0,
  message: ''
}

let autoUpdater = null
let updaterLoadError = ''
let portableMeta = null
let portableZipPath = ''

function snapshot() {
  return { ...state }
}

function publish(patch) {
  Object.assign(state, patch)
  const payload = snapshot()
  for (const win of BrowserWindow.getAllWindows()) {
    if (!win.isDestroyed()) win.webContents.send('update:status', payload)
  }
}

// ===== 安装版：electron-updater 下载 NSIS 安装包并静默安装 =====

function loadUpdater() {
  if (autoUpdater) return autoUpdater
  if (updaterLoadError) return null
  try {
    const { autoUpdater: instance } = require('electron-updater')
    instance.autoDownload = false
    instance.autoInstallOnAppQuit = true
    instance.on('checking-for-update', () =>
      publish({ status: 'checking', percent: 0, message: '正在检查更新…' })
    )
    instance.on('update-available', (info) =>
      publish({
        status: 'available',
        version: info?.version || '',
        notes: typeof info?.releaseNotes === 'string' ? info.releaseNotes : '',
        message: ''
      })
    )
    instance.on('update-not-available', () =>
      publish({ status: 'not-available', version: '', notes: '', message: '已是最新版本' })
    )
    instance.on('download-progress', (progress) =>
      publish({
        status: 'downloading',
        percent: Math.round(Number(progress?.percent) || 0),
        message: '正在下载更新…'
      })
    )
    instance.on('update-downloaded', (info) =>
      publish({
        status: 'downloaded',
        version: info?.version || state.version,
        percent: 100,
        message: '更新已下载，可立即重启安装'
      })
    )
    instance.on('error', (err) => publish({ status: 'error', message: err?.message || String(err) }))
    autoUpdater = instance
    return autoUpdater
  } catch (err) {
    updaterLoadError = err?.message || String(err)
    return null
  }
}

async function checkInstalled() {
  const updater = loadUpdater()
  if (!updater) {
    publish({ status: 'error', message: `更新模块加载失败：${updaterLoadError}` })
    return snapshot()
  }
  try {
    await updater.checkForUpdates()
  } catch (err) {
    publish({ status: 'error', message: err?.message || String(err) })
  }
  return snapshot()
}

// ===== 免安装版：下载 zip 校验后由 PowerShell 助手替换程序文件 =====

async function checkPortable() {
  let meta = null
  try {
    meta = await portableUpdate.fetchPortableMeta()
  } catch (err) {
    publish({ status: 'error', message: err?.message || String(err) })
    return snapshot()
  }
  if (!meta) {
    publish({ status: 'not-available', version: '', message: '尚未发布可用的更新包' })
    return snapshot()
  }
  if (portableUpdate.compareVersions(meta.version, app.getVersion()) <= 0) {
    publish({ status: 'not-available', version: '', notes: '', message: '已是最新版本' })
    return snapshot()
  }
  portableMeta = meta
  publish({ status: 'available', version: meta.version, notes: '', message: '' })
  return snapshot()
}

async function downloadPortable() {
  if (!portableMeta) {
    publish({ status: 'error', message: '请先检查更新' })
    return snapshot()
  }
  const dir = path.join(app.getPath('userData'), 'updates')
  let lastPercent = 0
  publish({ status: 'downloading', percent: 0, message: '正在下载更新包…' })
  try {
    const result = await portableUpdate.downloadZip({
      fileName: portableMeta.file.name,
      dir,
      expected: portableMeta.file,
      onProgress: (percent) => {
        if (percent === lastPercent) return
        lastPercent = percent
        publish({ percent })
      }
    })
    portableZipPath = result.filePath
    publish({ status: 'downloaded', percent: 100, message: '更新包已下载并通过校验，可立即重启更新' })
  } catch (err) {
    publish({ status: 'error', message: err?.message || String(err) })
  }
  return snapshot()
}

function installPortable() {
  if (!portableZipPath || !fs.existsSync(portableZipPath)) {
    publish({ status: 'error', message: '更新包不存在，请重新下载' })
    return snapshot()
  }
  try {
    portableUpdate.runUpdateScript({
      zipPath: portableZipPath,
      appDir: path.dirname(app.getPath('exe')),
      exeName: path.basename(app.getPath('exe')),
      logPath: path.join(app.getPath('temp'), 'dc-pos-update', 'update.log')
    })
  } catch (err) {
    publish({ status: 'error', message: `启动更新助手失败：${err?.message || err}` })
    return snapshot()
  }
  publish({ status: 'installing', percent: 100, message: '正在退出并替换程序文件，请稍候…' })
  setTimeout(() => app.quit(), 800)
  return snapshot()
}

// ===== 对外统一入口 =====

async function checkForUpdates() {
  const mode = detectInstallMode()
  if (mode === 'dev') {
    publish({
      status: 'unsupported',
      mode,
      message: '开发模式不支持检查更新，请在安装版或免安装版中检查。'
    })
    return snapshot()
  }
  publish({ mode, message: '' })
  return mode === 'portable' ? checkPortable() : checkInstalled()
}

async function downloadUpdate() {
  if (detectInstallMode() === 'portable') return downloadPortable()
  const updater = loadUpdater()
  if (!updater) {
    publish({ status: 'error', message: `更新模块加载失败：${updaterLoadError}` })
    return snapshot()
  }
  try {
    publish({ status: 'downloading', percent: 0, message: '正在下载更新…' })
    await updater.downloadUpdate()
  } catch (err) {
    publish({ status: 'error', message: err?.message || String(err) })
  }
  return snapshot()
}

function installUpdate() {
  if (detectInstallMode() === 'portable') return installPortable()
  const updater = loadUpdater()
  if (!updater) return snapshot()
  try {
    updater.quitAndInstall(false, true)
  } catch (err) {
    publish({ status: 'error', message: err?.message || String(err) })
  }
  return snapshot()
}

async function openReleasePage() {
  await shell.openExternal(RELEASES_PAGE)
  return snapshot()
}

// 启动后自动检查一次，避免店长忘记手动点；仅打包版本生效。
function scheduleAutoCheck(delayMs = 8000) {
  if (detectInstallMode() === 'dev') return
  setTimeout(() => {
    checkForUpdates().catch(() => {})
  }, delayMs)
}

function register() {
  const mode = detectInstallMode()
  publish({ mode })

  ipcMain.handle('update:state', () => snapshot())
  ipcMain.handle('update:check', () => checkForUpdates())
  ipcMain.handle('update:download', () => downloadUpdate())
  ipcMain.handle('update:install', () => installUpdate())
  ipcMain.handle('update:open-release', () => openReleasePage())

  scheduleAutoCheck()
}

module.exports = { register }

import { reactive } from 'vue'

// available=false 表示当前环境没有更新能力（浏览器调试模式或旧版预加载脚本）
export const update = reactive({
  available: Boolean(window.posApi?.checkUpdate),
  status: 'idle',
  mode: 'unknown',
  currentVersion: '',
  version: '',
  percent: 0,
  message: ''
})

let listenerBound = false

function apply(payload) {
  if (!payload) return
  Object.assign(update, payload)
}

export async function initUpdater() {
  if (!update.available) return
  if (!listenerBound) {
    listenerBound = true
    window.posApi.onUpdateStatus(apply)
  }
  try {
    apply(await window.posApi.updateState())
  } catch {
    // 读取初始状态失败不影响后续手动检查
  }
}

export async function checkUpdate() {
  if (!update.available) return
  apply(await window.posApi.checkUpdate())
}

export async function downloadUpdate() {
  if (!update.available) return
  apply(await window.posApi.downloadUpdate())
}

export async function installUpdate() {
  if (!update.available) return
  apply(await window.posApi.installUpdate())
}

export function openReleasePage() {
  window.posApi?.openReleasePage?.()
}

export const updateStatusText = {
  idle: '尚未检查更新',
  checking: '正在检查更新…',
  available: '发现新版本',
  downloading: '正在下载更新…',
  downloaded: '更新已下载',
  installing: '正在重启并更新…',
  'not-available': '已是最新版本',
  error: '检查更新失败',
  unsupported: '当前环境不支持自动更新'
}

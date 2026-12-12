const { app } = require('electron')
const fs = require('node:fs')
const path = require('node:path')

// dev：未打包运行
// installed：NSIS 安装版（安装目录里带卸载程序）
// portable：免安装 zip 版
function detectInstallMode() {
  if (!app.isPackaged) return 'dev'
  try {
    const exeDir = path.dirname(app.getPath('exe'))
    const hasUninstaller = fs.readdirSync(exeDir).some((name) => /^uninstall.*\.exe$/i.test(name))
    return hasUninstaller ? 'installed' : 'portable'
  } catch {
    return 'portable'
  }
}

module.exports = { detectInstallMode }

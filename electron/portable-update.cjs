const fs = require('node:fs')
const path = require('node:path')
const crypto = require('node:crypto')
const { spawn } = require('node:child_process')
const { once } = require('node:events')

// 免安装版更新源：发布 Release 时附带 portable.json 与 zip，均放在 latest 别名下
const DEFAULT_BASE_URL = 'https://github.com/luoyuanbin16/dc_pos/releases/latest/download'
const META_FILE = 'portable.json'
const SCRIPT_NAME = 'portable-update.ps1'

function baseUrl() {
  return (process.env.DC_POS_UPDATE_BASE || DEFAULT_BASE_URL).replace(/\/+$/, '')
}

function compareVersions(left, right) {
  const parse = (value) =>
    String(value || '')
      .replace(/^v/i, '')
      .split('.')
      .map((part) => parseInt(part, 10) || 0)
  const a = parse(left)
  const b = parse(right)
  const length = Math.max(a.length, b.length)
  for (let i = 0; i < length; i += 1) {
    const x = a[i] || 0
    const y = b[i] || 0
    if (x !== y) return x > y ? 1 : -1
  }
  return 0
}

// 没有已发布版本时返回 null，由调用方按“已是最新”处理
async function fetchPortableMeta() {
  const response = await fetch(`${baseUrl()}/${META_FILE}`, { cache: 'no-store' })
  if (response.status === 404) return null
  if (!response.ok) throw new Error(`获取更新信息失败（HTTP ${response.status}）`)
  const meta = await response.json()
  if (!meta?.version || !meta?.file?.name || !meta?.file?.sha512) {
    throw new Error('更新信息格式不正确，请检查 portable.json')
  }
  return meta
}

async function downloadZip({ fileName, dir, expected = {}, onProgress }) {
  fs.mkdirSync(dir, { recursive: true })
  const target = path.join(dir, fileName)
  const response = await fetch(`${baseUrl()}/${encodeURIComponent(fileName)}`, { cache: 'no-store' })
  if (!response.ok) throw new Error(`下载更新包失败（HTTP ${response.status}）`)

  const total = Number(response.headers.get('content-length') || expected.size || 0)
  const hash = crypto.createHash('sha512')
  const stream = fs.createWriteStream(target)
  let received = 0
  try {
    for await (const chunk of response.body) {
      received += chunk.length
      hash.update(chunk)
      if (!stream.write(chunk)) await once(stream, 'drain')
      if (onProgress) {
        onProgress(total ? Math.min(99, Math.round((received / total) * 100)) : 0)
      }
    }
    stream.end()
    await once(stream, 'finish')
  } catch (err) {
    stream.destroy()
    fs.rmSync(target, { force: true })
    throw err
  }

  const digest = hash.digest('base64')
  if (expected.size && received !== expected.size) {
    fs.rmSync(target, { force: true })
    throw new Error(`更新包大小校验失败（期望 ${expected.size}，实际 ${received}）`)
  }
  if (expected.sha512 && digest !== expected.sha512) {
    fs.rmSync(target, { force: true })
    throw new Error('更新包哈希校验失败，已删除下载文件')
  }
  return { filePath: target, size: received, sha512: digest }
}

// 写出一份独立的 PowerShell 助手，主程序退出后由它解压覆盖并重启
function runUpdateScript({ zipPath, appDir, exeName, logPath }) {
  const workDir = path.dirname(logPath)
  fs.mkdirSync(workDir, { recursive: true })
  const scriptPath = path.join(workDir, SCRIPT_NAME)
  // 以 Buffer 原样写出，保留脚本里的 UTF-8 BOM
  fs.writeFileSync(scriptPath, fs.readFileSync(path.join(__dirname, SCRIPT_NAME)))

  const args = [
    '-NoProfile',
    '-ExecutionPolicy',
    'Bypass',
    '-WindowStyle',
    'Hidden',
    '-File',
    scriptPath,
    '-WaitPid',
    String(process.pid),
    '-ZipPath',
    zipPath,
    '-AppDir',
    appDir,
    '-ExeName',
    exeName,
    '-LogPath',
    logPath
  ]
  const child = spawn('powershell.exe', args, {
    detached: true,
    stdio: 'ignore',
    windowsHide: true,
    cwd: workDir
  })
  child.unref()
  return scriptPath
}

module.exports = { baseUrl, compareVersions, fetchPortableMeta, downloadZip, runUpdateScript }

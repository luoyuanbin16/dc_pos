const { protocol } = require('electron')
const fs = require('node:fs')
const path = require('node:path')

const IMAGE_SCHEME = 'pos-img'
const IMAGE_MIME = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.bmp': 'image/bmp'
}

// 必须在 app ready 之前执行
protocol.registerSchemesAsPrivileged([
  {
    scheme: IMAGE_SCHEME,
    privileges: { standard: true, secure: true, supportFetchAPI: true, bypassCSP: true }
  }
])

// 菜品图片保存在 userData/images，通过 pos-img://image/<文件名> 提供给渲染进程
function registerImageProtocol(userDataDir) {
  const dir = path.join(userDataDir, 'images')
  fs.mkdirSync(dir, { recursive: true })
  protocol.handle(IMAGE_SCHEME, (request) => {
    try {
      const url = new URL(request.url)
      const fileName = path.basename(decodeURIComponent(url.pathname))
      const filePath = path.join(dir, fileName)
      if (!fileName || !fs.existsSync(filePath)) {
        return new Response('Not Found', { status: 404 })
      }
      const ext = path.extname(fileName).toLowerCase()
      return new Response(fs.readFileSync(filePath), {
        headers: { 'content-type': IMAGE_MIME[ext] || 'application/octet-stream' }
      })
    } catch {
      return new Response('Bad Request', { status: 400 })
    }
  })
}

module.exports = { IMAGE_SCHEME, IMAGE_MIME, registerImageProtocol }

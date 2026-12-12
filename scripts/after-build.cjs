const fs = require('node:fs')
const path = require('node:path')
const crypto = require('node:crypto')

// 打完 zip 后生成免安装版更新元数据，客户端据此比对版本并校验下载包
module.exports = async function afterAllArtifactBuild(buildResult) {
  const zipPath = buildResult.artifactPaths.find((file) => file.endsWith('.zip'))
  if (!zipPath || !fs.existsSync(zipPath)) return []

  const { version } = require('../package.json')
  const stat = fs.statSync(zipPath)
  const sha512 = crypto.createHash('sha512').update(fs.readFileSync(zipPath)).digest('base64')

  const meta = {
    version,
    releaseDate: new Date().toISOString(),
    file: {
      name: path.basename(zipPath),
      size: stat.size,
      sha512
    }
  }
  const outFile = path.join(buildResult.outDir, 'portable.json')
  fs.writeFileSync(outFile, `${JSON.stringify(meta, null, 2)}\n`)
  console.log(`  • generated portable.json  version=${version} size=${stat.size}`)
  return [outFile]
}

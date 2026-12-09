/**
 * Almanca web export → mobile/dist-de → publish/web-de (+ zip)
 */
const { spawnSync } = require('child_process')
const fs = require('fs')
const path = require('path')

const root = path.join(__dirname, '..')
const repoRoot = path.join(root, '..')
const distDe = path.join(root, 'dist-de')
const publishWebDe = path.join(repoRoot, 'publish', 'web-de')
const zipPath = path.join(repoRoot, 'publish', 'OtoServis-Web-DE.zip')

function run(cmd, args, env = {}) {
  const r = spawnSync(cmd, args, {
    cwd: root,
    env: { ...process.env, ...env },
    stdio: 'inherit',
    shell: true,
  })
  if (r.status !== 0) process.exit(r.status || 1)
}

function copyDir(src, dest) {
  fs.rmSync(dest, { recursive: true, force: true })
  fs.mkdirSync(dest, { recursive: true })
  fs.cpSync(src, dest, { recursive: true })
}

console.log('>> expo export (locale=de)')
run('npx', ['expo', 'export', '--platform', 'web', '--output-dir', 'dist-de'], {
  EXPO_PUBLIC_LOCALE: 'de',
})

console.log('>> patch-web-html')
run('node', ['scripts/patch-web-html.js'], {
  EXPO_PUBLIC_LOCALE: 'de',
  WEB_DIST_DIR: distDe,
})

// TR web.config varsa kopyala (SPA rewrite)
const trWebConfig = path.join(repoRoot, 'publish', 'web', 'web.config')
if (fs.existsSync(trWebConfig)) {
  fs.copyFileSync(trWebConfig, path.join(distDe, 'web.config'))
}

console.log('>> copy → publish/web-de')
copyDir(distDe, publishWebDe)

console.log('>> zip OtoServis-Web-DE.zip')
fs.rmSync(zipPath, { force: true })
run('powershell', [
  '-NoProfile',
  '-Command',
  `Compress-Archive -Path '${publishWebDe}\\*' -DestinationPath '${zipPath}' -Force`,
])

console.log(`Hazir: ${publishWebDe}`)
console.log(`Zip:   ${zipPath}`)

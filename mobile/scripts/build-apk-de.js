/**
 * Almanca APK — mevcut TR Android projesini bozmaz.
 * Geçici: applicationId = com.efogy.mobilservisiniz.de, EXPO_PUBLIC_LOCALE=de
 * Bitince build.gradle + strings.xml geri alınır.
 *
 * Çıktı: publish/MobilServisiniz-DE-{version}-{versionCode}.apk
 */
const { spawnSync } = require('child_process')
const fs = require('fs')
const path = require('path')

const root = path.join(__dirname, '..')
const repoRoot = path.join(root, '..')
const gradleFile = path.join(root, 'android', 'app', 'build.gradle')
const stringsFile = path.join(root, 'android', 'app', 'src', 'main', 'res', 'values', 'strings.xml')
const appJsonPath = path.join(root, 'app.json')
const envPath = path.join(root, '.env')

const DE_APPLICATION_ID = 'com.efogy.mobilservisiniz.de'
const DE_APP_NAME = 'MobilServisiniz DE'

function loadDotEnv(file) {
  const out = {}
  if (!fs.existsSync(file)) return out
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const t = line.trim()
    if (!t || t.startsWith('#')) continue
    const i = t.indexOf('=')
    if (i <= 0) continue
    out[t.slice(0, i).trim()] = t.slice(i + 1).trim()
  }
  return out
}

function run(cmd, args, env = {}) {
  const r = spawnSync(cmd, args, {
    cwd: path.join(root, 'android'),
    env: { ...process.env, ...env },
    stdio: 'inherit',
    shell: true,
  })
  if (r.status !== 0) throw new Error(`Komut basarisiz: ${cmd} ${args.join(' ')}`)
}

const appJson = JSON.parse(fs.readFileSync(appJsonPath, 'utf8'))
const versionName = appJson?.expo?.version || '0.0.0'
const versionCode = appJson?.expo?.android?.versionCode || 0
const envFile = loadDotEnv(envPath)

const gradleBackup = fs.readFileSync(gradleFile, 'utf8')
const stringsBackup = fs.readFileSync(stringsFile, 'utf8')
const TR_APPLICATION_ID_LINE = "applicationId 'com.efogy.mobilservisiniz'"

function restoreTr() {
  fs.writeFileSync(gradleFile, gradleBackup, 'utf8')
  fs.writeFileSync(stringsFile, stringsBackup, 'utf8')
  console.log('>> TR patch geri alindi (build.gradle + strings.xml)')
}

process.on('SIGINT', () => {
  restoreTr()
  process.exit(130)
})
process.on('SIGTERM', () => {
  restoreTr()
  process.exit(143)
})
process.on('exit', () => {
  try {
    // Çıkışta dosya DE’de kaldıysa TR’ye çek
    const cur = fs.readFileSync(gradleFile, 'utf8')
    if (cur.includes(`applicationId '${DE_APPLICATION_ID}'`)) {
      fs.writeFileSync(gradleFile, gradleBackup, 'utf8')
      fs.writeFileSync(stringsFile, stringsBackup, 'utf8')
    }
  } catch {
    /* ignore */
  }
})

let ok = false
try {
  console.log('>> DE patch (gecici)')
  if (!gradleBackup.includes(TR_APPLICATION_ID_LINE)) {
    throw new Error('build.gradle applicationId beklenen TR paketini icermiyor; iptal.')
  }
  if (gradleBackup.includes(`applicationId '${DE_APPLICATION_ID}'`)) {
    throw new Error('build.gradle zaten DE paketinde; once TR’ye al.')
  }
  fs.writeFileSync(
    gradleFile,
    gradleBackup.replace(TR_APPLICATION_ID_LINE, `applicationId '${DE_APPLICATION_ID}'`),
    'utf8',
  )
  fs.writeFileSync(
    stringsFile,
    stringsBackup.replace(
      /<string name="app_name">[^<]*<\/string>/,
      `<string name="app_name">${DE_APP_NAME}</string>`,
    ),
    'utf8',
  )

  // Windows uzun yol: kısa GRADLE_USER_HOME + ninja (README)
  const gradleUserHome = process.env.GRADLE_USER_HOME || 'C:\\gr\\gradle'
  fs.mkdirSync(gradleUserHome, { recursive: true })

  console.log(`>> gradle assembleRelease (locale=de, id=${DE_APPLICATION_ID})`)
  console.log(`>> GRADLE_USER_HOME=${gradleUserHome}`)
  run(
    '.\\gradlew.bat',
    ['assembleRelease', '-PreactNativeArchitectures=arm64-v8a'],
    {
      EXPO_PUBLIC_LOCALE: 'de',
      EXPO_PUBLIC_GEMINI_API_KEY: envFile.EXPO_PUBLIC_GEMINI_API_KEY || process.env.EXPO_PUBLIC_GEMINI_API_KEY || '',
      GRADLE_USER_HOME: gradleUserHome,
    },
  )

  const builtApk = path.join(
    root,
    'android',
    'app',
    'build',
    'outputs',
    'apk',
    'release',
    'app-release.apk',
  )
  if (!fs.existsSync(builtApk)) throw new Error(`APK bulunamadi: ${builtApk}`)

  const publishDir = path.join(repoRoot, 'publish')
  fs.mkdirSync(publishDir, { recursive: true })
  const outName = `MobilServisiniz-DE-${versionName}-${versionCode}.apk`
  const outPath = path.join(publishDir, outName)
  fs.copyFileSync(builtApk, outPath)
  console.log(`Hazir: ${outPath}`)
  console.log(`Paket: ${DE_APPLICATION_ID} (TR Play uygulamasi yaninda kurulabilir)`)
  ok = true
} finally {
  restoreTr()
}

if (!ok) process.exit(1)

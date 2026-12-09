const fs = require('fs')
const path = require('path')

const distDir = process.env.WEB_DIST_DIR
  ? path.resolve(process.env.WEB_DIST_DIR)
  : path.join(__dirname, '..', 'dist')
const locale = (process.env.EXPO_PUBLIC_LOCALE || 'tr').trim().toLowerCase() === 'de' ? 'de' : 'tr'
const htmlLang = locale === 'de' ? 'de' : 'tr'
const appTitle = locale === 'de' ? 'MobilServisiniz DE' : 'MobilServisiniz'

const file = path.join(distDir, 'index.html')
let html = fs.readFileSync(file, 'utf8')

html = html.replace(
  'width=device-width, initial-scale=1, shrink-to-fit=no',
  'width=device-width, initial-scale=1, viewport-fit=cover',
)

html = html.replace(/<html lang="[^"]*">/, `<html lang="${htmlLang}">`)

if (html.includes('<title>') && !html.includes(appTitle)) {
  html = html.replace(/<title>[^<]*<\/title>/, `<title>${appTitle}</title>`)
}

const tags = `
    <meta http-equiv="Cache-Control" content="no-cache, no-store, must-revalidate" />
    <meta http-equiv="Pragma" content="no-cache" />
    <meta http-equiv="Expires" content="0" />
    <meta name="theme-color" content="#2f4a86" />
    <meta name="apple-mobile-web-app-capable" content="yes" />
    <meta name="mobile-web-app-capable" content="yes" />
    <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />
    <meta name="apple-mobile-web-app-title" content="${appTitle}" />
    <link rel="apple-touch-icon" href="/apple-touch-icon.png" />
    <link rel="manifest" href="/manifest.webmanifest" />
    <style>
      html, body {
        height: 100%;
        min-height: 100%;
        min-height: -webkit-fill-available;
        min-height: 100dvh;
        margin: 0;
        background: #ffffff;
      }
      #root {
        position: fixed;
        inset: 0;
        display: flex;
        flex-direction: column;
        width: 100%;
        height: 100%;
        height: 100dvh;
        min-height: -webkit-fill-available;
        overflow: hidden;
        background: #ffffff;
      }
    </style>`

if (!html.includes('manifest.webmanifest')) {
  html = html.replace('</head>', `${tags}\n  </head>`)
} else if (!html.includes('http-equiv="Cache-Control"')) {
  html = html.replace(
    '<meta name="theme-color"',
    '<meta http-equiv="Cache-Control" content="no-cache, no-store, must-revalidate" />\n    <meta http-equiv="Pragma" content="no-cache" />\n    <meta http-equiv="Expires" content="0" />\n    <meta name="theme-color"',
  )
}

fs.writeFileSync(file, html)

const manifestPath = path.join(distDir, 'manifest.webmanifest')
if (fs.existsSync(manifestPath)) {
  try {
    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'))
    manifest.name = appTitle
    manifest.short_name = locale === 'de' ? 'MS DE' : 'MobilServisiniz'
    manifest.lang = htmlLang
    fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2))
  } catch (e) {
    console.warn('manifest.webmanifest guncellenemedi:', e.message)
  }
}

console.log(`index.html guncellendi (${htmlLang}) → ${file}`)

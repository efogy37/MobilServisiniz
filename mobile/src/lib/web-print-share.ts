import { Alert, Platform } from 'react-native'
import { t } from '@/i18n'

/** Ana ekrana eklenmiş / standalone PWA mı? */
export function isStandalonePwa(): boolean {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return false
  const nav = window.navigator as Navigator & { standalone?: boolean }
  return (
    nav.standalone === true ||
    window.matchMedia('(display-mode: standalone)').matches ||
    window.matchMedia('(display-mode: fullscreen)').matches ||
    window.matchMedia('(display-mode: minimal-ui)').matches
  )
}

function downloadBlob(content: BlobPart, filename: string, mime: string) {
  const blob = new Blob([content], { type: mime })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.rel = 'noopener'
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1500)
}

function ensureHtmlFilename(name: string) {
  const base = name.replace(/\.(html?|pdf)$/i, '')
  return `${base || 'belge'}.html`
}

async function shareHtmlFile(html: string, filename: string): Promise<boolean> {
  try {
    const safeName = ensureHtmlFilename(filename)
    const file = new File([html], safeName, { type: 'text/html' })
    if (!navigator.share || !navigator.canShare?.({ files: [file] })) return false
    await navigator.share({ files: [file], title: safeName })
    return true
  } catch (e) {
    // Kullanıcı iptali = başarılı say (hata gösterme)
    if (e instanceof Error && (e.name === 'AbortError' || /cancel|dismiss/i.test(e.message))) {
      return true
    }
    return false
  }
}

/**
 * Web / PWA: tablo HTML önizleme (göründüğü gibi).
 * Tarayıcı: Yazdır → “PDF olarak kaydet”.
 * PWA: HTML paylaş / indir.
 */
export function openWebPrintPreview(html: string, opts?: { title?: string; filename?: string }) {
  if (typeof document === 'undefined') return

  const title = opts?.title ?? t('webPrint.preview')
  const filename = ensureHtmlFilename(opts?.filename ?? t('webPrint.defaultFilename'))
  const frameId = 'ms-print-frame'
  document.getElementById(frameId)?.remove()

  const standalone = isStandalonePwa()
  const primaryLabel = standalone ? t('webPrint.shareDownload') : t('webPrint.pdfPrint')

  const frame = document.createElement('iframe')
  frame.id = frameId
  frame.setAttribute('title', title)
  frame.style.cssText =
    'position:fixed;inset:0;width:100%;height:100%;border:0;background:#fff;z-index:2147483647;'
  document.body.appendChild(frame)

  const doc = frame.contentDocument
  const win = frame.contentWindow
  if (!doc || !win) {
    frame.remove()
    Alert.alert(title, t('webPrint.previewFailed'))
    return
  }

  const withActions = html.replace(
    '</body>',
    `<div class="noprint" style="position:sticky;bottom:0;display:flex;gap:8px;padding:12px 16px calc(12px + env(safe-area-inset-bottom, 0px));background:#fff;border-top:1px solid #e5e7eb;z-index:2;">
      <button id="ms-print" type="button" style="flex:1;height:48px;border:0;border-radius:12px;background:#2f4a86;color:#fff;font-weight:700;font-size:16px;">${primaryLabel}</button>
      <button id="ms-close" type="button" style="flex:1;height:48px;border:0;border-radius:12px;background:#e8eaef;color:#2b3244;font-weight:700;font-size:16px;">${t('common.close')}</button>
    </div>
    <style>@media print { .noprint { display: none !important; } }</style>
    </body>`,
  )

  const runPrimary = async () => {
    if (standalone) {
      const shared = await shareHtmlFile(html, filename)
      if (shared) return
      downloadBlob(html, filename, 'text/html;charset=utf-8')
      Alert.alert(t('webPrint.downloadedTitle'), t('webPrint.downloadedBody'))
      return
    }

    try {
      win.focus()
      win.print()
    } catch {
      downloadBlob(html, filename, 'text/html;charset=utf-8')
    }
  }

  const bind = () => {
    doc.getElementById('ms-print')?.addEventListener('click', () => {
      void runPrimary()
    })
    doc.getElementById('ms-close')?.addEventListener('click', () => frame.remove())
  }

  doc.open()
  doc.write(withActions)
  doc.close()
  if (doc.readyState === 'complete') bind()
  else frame.addEventListener('load', bind, { once: true })
}

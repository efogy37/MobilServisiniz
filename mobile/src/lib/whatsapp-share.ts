import { Alert, Linking } from 'react-native'
import { t } from '@/i18n'

/**
 * Geçerli TR cep için `90…` döner; yoksa boş string.
 * Boşken WhatsApp sohbet seçicisiyle (numarasız) açılır — hata verilmez.
 */
export function normalizePhoneForWhatsApp(phone: string | null | undefined): string {
  let p = (phone ?? '').replace(/[^\d]/g, '')
  if (!p) return ''
  if (p.startsWith('90') && p.length >= 12) p = p.slice(2)
  if (p.startsWith('0')) p = p.slice(1)
  if (p.length < 10) return ''
  return `90${p}`
}

export function hasWhatsAppPhone(phone: string | null | undefined): boolean {
  return normalizePhoneForWhatsApp(phone).length > 0
}

/** Metni WhatsApp'a gönder; numara yoksa kişi seçtirir. */
export async function openWhatsAppShare(
  phoneRaw: string | null | undefined,
  text: string,
): Promise<boolean> {
  const phone = normalizePhoneForWhatsApp(phoneRaw)
  const encoded = encodeURIComponent(text)
  const appUrl = phone
    ? `whatsapp://send?phone=${phone}&text=${encoded}`
    : `whatsapp://send?text=${encoded}`
  const webUrl = phone
    ? `https://wa.me/${phone}?text=${encoded}`
    : `https://wa.me/?text=${encoded}`

  try {
    const canOpen = await Linking.canOpenURL(appUrl)
    await Linking.openURL(canOpen ? appUrl : webUrl)
    return true
  } catch {
    try {
      await Linking.openURL(webUrl)
      return true
    } catch {
      Alert.alert(t('alerts.whatsappFailed'), t('alerts.whatsappMissing'))
      return false
    }
  }
}

/** Android SEND intent extra — jid yalnızca geçerli numara varsa. */
export function whatsAppAndroidShareExtra(
  contentUri: string,
  caption: string,
  phoneRaw?: string | null,
): Record<string, string> {
  const extra: Record<string, string> = {
    'android.intent.extra.STREAM': contentUri,
    'android.intent.extra.TEXT': caption,
  }
  const phone = normalizePhoneForWhatsApp(phoneRaw)
  if (phone) extra.jid = `${phone}@s.whatsapp.net`
  return extra
}

/** Paylaşım iptali mi? (Alert göstermemek için) */
export function isShareCancelled(e: unknown): boolean {
  if (!e || typeof e !== 'object') return false
  const err = e as { name?: string; message?: string }
  if (err.name === 'AbortError') return true
  const msg = (err.message ?? '').toLowerCase()
  return (
    msg.includes('cancel') ||
    msg.includes('dismiss') ||
    msg.includes('user did not share') ||
    msg.includes('sharing cancelled')
  )
}

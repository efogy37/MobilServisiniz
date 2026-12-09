import { useEffect, useMemo, useRef, useState } from 'react'
import {
  ActivityIndicator,
  Alert,
  Image,
  Linking,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  Share,
  Text,
  TextInput,
  View,
} from 'react-native'
import * as ImagePicker from 'expo-image-picker'
import * as DocumentPicker from 'expo-document-picker'
import { readUriAsBase64 } from '@/lib/read-base64'
import * as Print from 'expo-print'
import * as Sharing from 'expo-sharing'
import { openWebPrintPreview } from '@/lib/web-print-share'
import {
  Phone,
  MapPin,
  Plus,
  Wrench,
  Package,
  MessageSquareWarning,
  Info,
  Check,
  Pencil,
  Trash2,
  User,
  Truck,
  Undo2,
  Search,
  X,
  Share2,
  ChevronDown,
  ChevronUp,
  History,
  Camera,
  ImagePlus,
  PlayCircle,
  CalendarPlus,
  FileText,
  MessageCircle,
  Banknote,
  Landmark,
  Sparkles,
} from 'lucide-react-native'
import { cn } from '@/lib/utils'
import {
  STATUS_LABELS,
  COMPLAINT_CATEGORY_ORDER,
  type Complaint,
  type ComplaintCategory,
  type JobStatus,
  type ProductItem,
  type ServiceItem,
  type Supplier,
  type Vehicle,
} from '@/lib/types'
import { TextField, TextArea, SelectField } from '@/components/form-field'
import {
  ArrivalDateField,
  arrivalFromApi,
  openedAtIfChanged,
  turkeyNowIso,
} from '@/components/arrival-date-field'
import { AppSheet, SheetActionList, SheetCancelButton } from '@/components/app-modal'
import { KeyboardAwareScrollView } from '@/components/keyboard-aware-scroll'
import { formatCurrency, formatDate, formatDateTime, formatTime } from '@/lib/format'
import { colors, withAlpha } from '@/lib/theme'
import { cardShadow } from '@/components/vehicle-card'
import type {
  CurrentUser,
  StaffMember,
  StatusHistoryEntry,
  StockProductLite,
  WorkOrderImage,
  WorkOrderPayment,
  WorkOrderPaymentResult,
} from '@/lib/api'
import {
  absoluteImageUrl,
  createSupplier,
  deleteWorkOrderImage,
  getCachedEntitlements,
  getShopPaymentInfo,
  getStoredShopName,
  getSupplierLedger,
  refreshVehicle,
  getWorkOrderHistory,
  getWorkOrderImages,
  listStockProducts,
  listSuppliers,
  listWorkOrderPayments,
  mapFuel,
  recordSupplierPayment,
  matchStockLinesApi,
  scanInvoiceApi,
  uploadWorkOrderImage,
  type InvoiceScanLine,
  type VehicleInfoPayload,
  type ShopPaymentInfo,
  WorkOrderCompletedError,
  WorkOrderReopenBlockedError,
} from '@/lib/api'
import {
  SERVICE_CATEGORY_LABELS,
  serviceCatalog as defaultCatalog,
  type ServiceCatalogItem,
  type ServiceCategory,
} from '@/lib/service-catalog'
import { scanRuhsat } from '@/lib/ai-scan'
import { MatchBadge, PdfCodeFields, StockMatchSheet } from '@/components/stock-match-sheet'
import {
  applyPdfLineCodes,
  matchStateFromResult,
  suggestStockCodeFromRaw,
  type StockMatchDecision,
  type StockMatchState,
} from '@/lib/stock-match'
import {
  complaintCategoryLabel,
  fuelOptionLabel,
  htmlLang,
  numberLocale,
  payMethodLabel,
  roleLabel,
  statusLabel,
  statusShortLabel,
  t,
} from '@/i18n'

const ASSIGNABLE_ROLES = ['admin', 'usta']

const STATUS_STEP_KEYS: JobStatus[] = [
  'bekliyor',
  'islemde',
  'tamamlandi',
  'odeme_tamamlandi',
  'teslim_edildi',
]

function statusSteps(): { key: JobStatus; short: string }[] {
  return STATUS_STEP_KEYS.map((key) => ({ key, short: statusShortLabel(key) }))
}

function statusStepIndex(status: JobStatus): number {
  const i = STATUS_STEP_KEYS.indexOf(status)
  return i >= 0 ? i : 0
}

function showError(e: unknown) {
  Alert.alert(t('alerts.errorTitle'), e instanceof Error ? e.message : t('alerts.operationFailed'))
}

/** Kayıt sonrası fotoğraf yükler; hata olursa kullanıcıya gösterir. */
async function attachPhotoAfterSave(
  workOrderId: string | undefined,
  photoUri: string | null,
  imageType: 'ruhsat' | 'arac' | 'hasar' | 'diger',
  opts?: { complaintId?: string; serviceId?: string },
): Promise<boolean> {
  if (!photoUri) return true
  if (!workOrderId) {
    Alert.alert(t('alerts.photoUploadFailed'), t('alerts.workOrderMissingRefresh'))
    return false
  }
  try {
    await uploadWorkOrderImage(
      workOrderId,
      photoUri,
      imageType,
      opts?.complaintId,
      opts?.serviceId,
    )
    return true
  } catch (e) {
    Alert.alert(
      t('alerts.photoUploadFailed'),
      e instanceof Error ? e.message : t('vehicleDetail.photoAddedUploadFail'),
    )
    return false
  }
}

function normalizePhoneForWhatsApp(phone: string): string {
  let p = phone.replace(/[^\d]/g, '')
  if (p.startsWith('90') && p.length > 10) p = p.slice(2)
  if (p.startsWith('0')) p = p.slice(1)
  return `90${p}`
}

function resolveTotals(vehicle: Vehicle) {
  const activeProducts = vehicle.products.filter((p) => !p.returnedAt)
  const laborTotal = vehicle.laborTotal ?? vehicle.services.reduce((s, i) => s + i.price, 0)
  const partsTotal =
    vehicle.partsTotal ?? activeProducts.reduce((s, i) => s + i.price * i.quantity, 0)
  const subtotal = Math.round((laborTotal + partsTotal) * 100) / 100
  let discount = Number(vehicle.discount) || 0
  // Bazı istemcilerde discount alanı gelmezse grandTotal farkından çıkar.
  if (discount <= 0 && vehicle.grandTotal != null) {
    const implied = Math.round((subtotal - Number(vehicle.grandTotal)) * 100) / 100
    if (implied > 0.005) discount = implied
  }
  const grandTotal =
    vehicle.grandTotal != null
      ? Number(vehicle.grandTotal)
      : Math.max(0, Math.round((subtotal - discount) * 100) / 100)
  return { activeProducts, laborTotal, partsTotal, subtotal, discount, grandTotal }
}

function formatKmLabel(km: string): string {
  const digits = km.replace(/\D/g, '')
  if (!digits) return ''
  const n = Number(digits)
  if (!Number.isFinite(n)) return `${km.trim()} km`
  return `${n.toLocaleString(numberLocale)} km`
}

function buildSummaryText(vehicle: Vehicle, shopName?: string | null): string {
  const { activeProducts, laborTotal, partsTotal, subtotal, discount, grandTotal } =
    resolveTotals(vehicle)
  const shop = shopName?.trim()
  const kmLabel = formatKmLabel(vehicle.km)
  const upperLocale = numberLocale.startsWith('de') ? 'de-DE' : 'tr-TR'

  const lines: string[] = []
  if (shop) lines.push(shop.toLocaleUpperCase(upperLocale), '')
  lines.push(
    t('pdf.formTitle'),
    `${vehicle.plate} — ${vehicle.brand} ${vehicle.model}`,
    `${t('pdf.customer')}: ${vehicle.customer.name}`,
    `${t('pdf.serviceDate')}: ${vehicle.createdAt ? formatDateTime(vehicle.createdAt) : '—'}`,
  )
  if (kmLabel) lines.push(`${t('pdf.arrivalKm')}: ${kmLabel}`)
  lines.push(`${t('pdf.status')}: ${statusLabel(vehicle.status)}`)

  if (vehicle.services.length > 0) {
    lines.push('', `${t('pdf.services')}:`)
    vehicle.services.forEach((s) => lines.push(`- ${s.title}: ${formatCurrency(s.price)}`))
  }
  if (activeProducts.length > 0) {
    lines.push('', `${t('pdf.parts')}:`)
    activeProducts.forEach((p) =>
      lines.push(
        `- ${p.name} (${t('pdf.qty', { n: p.quantity })}): ${formatCurrency(p.price * p.quantity)}`,
      ),
    )
  }

  lines.push(
    '',
    `${t('pdf.labor')}: ${formatCurrency(laborTotal)}`,
    `${t('pdf.materials')}: ${formatCurrency(partsTotal)}`,
  )
  if (discount > 0) {
    lines.push(
      `${t('pdf.subtotal')}: ${formatCurrency(subtotal)}`,
      `${t('pdf.discount')}: -${formatCurrency(discount)}`,
    )
  }
  lines.push(`${t('pdf.total')}: ${formatCurrency(grandTotal)}`)
  return lines.join('\n')
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

function buildSummaryHtml(vehicle: Vehicle, shopName?: string | null): string {
  const { activeProducts, laborTotal, partsTotal, subtotal, discount, grandTotal } =
    resolveTotals(vehicle)
  const shop = shopName?.trim()
  const upperLocale = numberLocale.startsWith('de') ? 'de-DE' : 'tr-TR'
  const shopUpper = shop ? shop.toLocaleUpperCase(upperLocale) : ''
  const kmLabel = formatKmLabel(vehicle.km)
  const vehicleLine = [vehicle.brand, vehicle.model, vehicle.year].filter(Boolean).join(' ')

  const infoRows = [
    [t('pdf.plate'), vehicle.plate],
    [t('pdf.vehicle'), vehicleLine || '—'],
    [t('pdf.customer'), vehicle.customer.name],
    [t('pdf.phone'), vehicle.customer.phone || '—'],
    [t('pdf.serviceDate'), vehicle.createdAt ? formatDateTime(vehicle.createdAt) : '—'],
    ...(kmLabel ? [[t('pdf.arrivalKm'), kmLabel]] : []),
    [t('pdf.status'), statusLabel(vehicle.status)],
  ]
    .map(
      ([label, value]) =>
        `<tr><th>${escapeHtml(label)}</th><td>${escapeHtml(String(value))}</td></tr>`,
    )
    .join('')

  const serviceRows = vehicle.services
    .map(
      (s) =>
        `<tr><td>${escapeHtml(s.title)}</td><td class="num">${formatCurrency(s.price)}</td></tr>`,
    )
    .join('')
  const productRows = activeProducts
    .map(
      (p) =>
        `<tr><td>${escapeHtml(p.name)}</td><td class="qty">${escapeHtml(String(p.quantity))}</td><td class="num">${formatCurrency(p.price * p.quantity)}</td></tr>`,
    )
    .join('')

  const discountRows =
    discount > 0
      ? `<tr><th>${escapeHtml(t('pdf.subtotal'))}</th><td class="num">${formatCurrency(subtotal)}</td></tr>
         <tr class="disc"><th>${escapeHtml(t('pdf.discount'))}</th><td class="num">-${formatCurrency(discount)}</td></tr>`
      : ''

  return `<!DOCTYPE html>
<html lang="${htmlLang}">
<head>
<meta charset="utf-8" />
<title>${escapeHtml(t('pdf.formTitle'))}</title>
<style>
  * { box-sizing: border-box; }
  html, body { margin: 0; padding: 0; background: #fff; }
  body {
    font-family: Helvetica, Arial, sans-serif;
    color: #111;
    padding: 28px 32px;
    font-size: 13px;
    line-height: 1.35;
  }
  .shop {
    text-align: center;
    font-size: 22px;
    font-weight: 800;
    letter-spacing: .04em;
    text-transform: uppercase;
    margin: 0 0 4px;
  }
  .title {
    text-align: center;
    font-size: 16px;
    font-weight: 800;
    margin: 0 0 18px;
    padding-bottom: 12px;
    border-bottom: 2px solid #111;
  }
  .sec {
    font-size: 12px;
    font-weight: 800;
    text-transform: uppercase;
    letter-spacing: .04em;
    margin: 18px 0 8px;
    color: #111;
  }
  table {
    width: 100%;
    border-collapse: collapse;
    table-layout: fixed;
  }
  .info th, .info td,
  .grid th, .grid td,
  .sum th, .sum td {
    border: 1px solid #222;
    padding: 8px 10px;
    vertical-align: middle;
  }
  .info th {
    width: 32%;
    text-align: left;
    background: #efefef;
    font-weight: 700;
  }
  .info td { font-weight: 600; }
  .grid thead th {
    background: #2f4a86;
    color: #fff;
    font-weight: 700;
    text-align: left;
  }
  .grid td.num, .grid th.num,
  .sum td.num { text-align: right; white-space: nowrap; }
  .grid td.qty, .grid th.qty { text-align: center; width: 72px; }
  .grid th.num { width: 120px; text-align: right; }
  .sum th {
    width: 70%;
    text-align: left;
    background: #efefef;
    font-weight: 700;
  }
  .sum tr.disc th, .sum tr.disc td { color: #9a3412; background: #fff7ed; }
  .sum tr.total th, .sum tr.total td {
    background: #2f4a86;
    color: #fff;
    font-weight: 800;
    font-size: 14px;
  }
</style>
</head>
<body>
  ${shopUpper ? `<div class="shop">${escapeHtml(shopUpper)}</div>` : ''}
  <div class="title">${escapeHtml(t('pdf.formTitle'))}</div>

  <table class="info">${infoRows}</table>

  ${
    vehicle.services.length > 0
      ? `<div class="sec">${escapeHtml(t('pdf.services'))}</div>
  <table class="grid">
    <thead><tr><th>${escapeHtml(t('pdf.colDescription'))}</th><th class="num">${escapeHtml(t('pdf.colAmount'))}</th></tr></thead>
    <tbody>${serviceRows}</tbody>
  </table>`
      : ''
  }

  ${
    activeProducts.length > 0
      ? `<div class="sec">${escapeHtml(t('pdf.parts'))}</div>
  <table class="grid">
    <thead><tr><th>${escapeHtml(t('pdf.colDescription'))}</th><th class="qty">${escapeHtml(t('pdf.colQty'))}</th><th class="num">${escapeHtml(t('pdf.colAmount'))}</th></tr></thead>
    <tbody>${productRows}</tbody>
  </table>`
      : ''
  }

  <div class="sec">${escapeHtml(t('pdf.total'))}</div>
  <table class="sum">
    <tr><th>${escapeHtml(t('pdf.labor'))}</th><td class="num">${formatCurrency(laborTotal)}</td></tr>
    <tr><th>${escapeHtml(t('pdf.materials'))}</th><td class="num">${formatCurrency(partsTotal)}</td></tr>
    ${discountRows}
    <tr class="total"><th>${escapeHtml(t('pdf.total'))}</th><td class="num">${formatCurrency(grandTotal)}</td></tr>
  </table>
</body>
</html>`
}

function openPrintPreview(html: string, plate?: string) {
  openWebPrintPreview(html, {
    title: t('pdf.formTitle'),
    filename: `servis-formu-${(plate || 'belge').replace(/\s+/g, '')}.html`,
  })
}

async function resolveVehicleForShare(vehicle: Vehicle): Promise<Vehicle> {
  if (!vehicle.workOrderId) return vehicle
  try {
    return await refreshVehicle(vehicle.workOrderId)
  } catch {
    return vehicle
  }
}

async function openWhatsAppToCustomer(phoneRaw: string, text: string) {
  const phone = normalizePhoneForWhatsApp(phoneRaw)
  const appUrl = `whatsapp://send?phone=${phone}&text=${encodeURIComponent(text)}`
  const webUrl = `https://wa.me/${phone}?text=${encodeURIComponent(text)}`
  try {
    const canOpen = await Linking.canOpenURL(appUrl)
    await Linking.openURL(canOpen ? appUrl : webUrl)
  } catch {
    Alert.alert(t('alerts.whatsappFailed'), t('alerts.whatsappMissing'))
  }
}

/** Android: PDF'i WhatsApp'a, mümkünse ilgili müşteri sohbetine gönder. */
async function sharePdfToWhatsAppAndroid(fileUri: string, phoneRaw: string, caption: string) {
  const phone = normalizePhoneForWhatsApp(phoneRaw)
  const FileSystem = await import('expo-file-system/legacy')
  const IntentLauncher = await import('expo-intent-launcher')
  const contentUri = await FileSystem.getContentUriAsync(fileUri)
  await IntentLauncher.startActivityAsync('android.intent.action.SEND', {
    type: 'application/pdf',
    packageName: 'com.whatsapp',
    flags: 1,
    extra: {
      'android.intent.extra.STREAM': contentUri,
      'android.intent.extra.TEXT': caption,
      jid: `${phone}@s.whatsapp.net`,
    },
  })
}

async function sharePdf(vehicle: Vehicle) {
  const fresh = await resolveVehicleForShare(vehicle)
  const shopName = await getStoredShopName()
  const html = buildSummaryHtml(fresh, shopName)
  const caption = `${fresh.plate} — ${fresh.brand} ${fresh.model}\n${t('vehicleDetail.customerLine', { name: fresh.customer.name })}`

  // Web: HTML tablo önizleme (PDF butonu aynı görünümü indirir) + WhatsApp metin.
  if (Platform.OS === 'web') {
    openPrintPreview(html, fresh.plate)
    await openWhatsAppToCustomer(
      fresh.customer.phone,
      `${caption}\n\n${t('vehicleDetail.pdfWhatsappCaption')}`,
    )
    return
  }

  try {
    const { uri } = await Print.printToFileAsync({ html })

    if (Platform.OS === 'android') {
      try {
        await sharePdfToWhatsAppAndroid(uri, fresh.customer.phone, caption)
        return
      } catch {
        /* WhatsApp intent başarısızsa sohbet + genel paylaşım */
      }
    }

    // iOS / Android yedek: müşteri sohbetini aç + PDF paylaşım ekranı
    await openWhatsAppToCustomer(fresh.customer.phone, caption)
    const canShare = await Sharing.isAvailableAsync()
    if (canShare) {
      await Sharing.shareAsync(uri, {
        mimeType: 'application/pdf',
        UTI: 'com.adobe.pdf',
        dialogTitle: t('vehicleDetail.pdfDialogTitle'),
      })
    } else {
      Alert.alert(t('alerts.shareUnavailable'), t('alerts.sharePdfUnavailable'))
    }
  } catch (e) {
    showError(e)
  }
}

async function shareAsText(vehicle: Vehicle) {
  const fresh = await resolveVehicleForShare(vehicle)
  const text = buildSummaryText(fresh, await getStoredShopName())
  if (Platform.OS === 'web') {
    try {
      if (typeof navigator !== 'undefined' && navigator.share) {
        await navigator.share({ text, title: fresh.plate })
        return
      }
    } catch (e) {
      if (e instanceof Error && e.name === 'AbortError') return
    }
    try {
      await navigator.clipboard.writeText(text)
      Alert.alert(t('alerts.copied'), t('alerts.jobSummaryCopied'))
    } catch (e) {
      showError(e)
    }
    return
  }
  try {
    await Share.share({ message: text })
  } catch (e) {
    showError(e)
  }
}

async function shareViaWhatsApp(vehicle: Vehicle) {
  const fresh = await resolveVehicleForShare(vehicle)
  const text = buildSummaryText(fresh, await getStoredShopName())
  await openWhatsAppToCustomer(fresh.customer.phone, text)
}

type Tab = 'bilgiler' | 'sikayet' | 'islem' | 'urun'
type IconType = typeof Wrench

function detailTabs(): { key: Tab; label: string }[] {
  return [
    { key: 'bilgiler', label: t('vehicleDetail.tabInfo') },
    { key: 'sikayet', label: t('vehicleDetail.tabComplaint') },
    { key: 'islem', label: t('vehicleDetail.tabServices') },
    { key: 'urun', label: t('vehicleDetail.tabProducts') },
  ]
}

export function VehicleDetail({
  vehicle,
  serviceCatalog: catalogProp,
  serviceCategories = [],
  currentUser,
  staff,
  onBack: _onBack,
  onAddComplaint,
  onUpdateComplaint,
  onDeleteComplaint,
  onAddService,
  onUpdateService,
  onDeleteService,
  onAddProduct,
  onUpdateProduct,
  onDeleteProduct,
  onReturnProductToSupplier,
  onSetStatus,
  onAddPayment,
  onUpdatePayment,
  onDeletePayment,
  onUpdateDiscount,
  onOpenNewVisit,
  onDeleteWaiting,
  onUpdateVehicle,
}: {
  vehicle: Vehicle
  serviceCatalog?: ServiceCatalogItem[]
  serviceCategories?: ServiceCategory[]
  currentUser: CurrentUser | null
  staff: StaffMember[]
  onBack: () => void
  onAddComplaint: (text: string, category: ComplaintCategory) => Promise<string | undefined>
  onUpdateComplaint: (complaintId: string, text: string, category: ComplaintCategory) => void
  onDeleteComplaint: (complaintId: string) => void
  onAddService: (s: Omit<ServiceItem, 'id'>, force?: boolean) => Promise<string | undefined>
  onUpdateService: (id: string, s: Omit<ServiceItem, 'id'>) => void
  onDeleteService: (id: string) => void
  onAddProduct: (p: Omit<ProductItem, 'id'>, force?: boolean) => Promise<void>
  onUpdateProduct: (id: string, p: Omit<ProductItem, 'id'>) => void | Promise<void>
  onDeleteProduct: (id: string) => void
  onReturnProductToSupplier: (id: string) => void
  onSetStatus: (
    status: JobStatus,
    assignment?: { assignedUserId?: string; assignedUserName?: string },
  ) => Promise<void>
  onAddPayment: (
    amount: number,
    method: 'nakit' | 'kart' | 'havale',
  ) => Promise<WorkOrderPaymentResult>
  onUpdatePayment: (
    paymentId: string,
    amount: number,
    method: 'nakit' | 'kart' | 'havale',
  ) => Promise<WorkOrderPaymentResult>
  onDeletePayment: (paymentId: string) => Promise<WorkOrderPaymentResult>
  onUpdateDiscount: (amount: number) => Promise<WorkOrderPaymentResult>
  onOpenNewVisit: (complaint?: string, openedAt?: string) => void
  onDeleteWaiting?: () => Promise<void>
  onUpdateVehicle: (data: VehicleInfoPayload, opts?: { ruhsatUri?: string }) => Promise<void>
}) {
  const serviceCatalog = catalogProp ?? defaultCatalog
  const [tab, setTab] = useState<Tab>('bilgiler')
  const [assignOpen, setAssignOpen] = useState(false)
  const [newVisitOpen, setNewVisitOpen] = useState(false)
  const [newVisitDate, setNewVisitDate] = useState(turkeyNowIso)
  const initialNewVisitRef = useRef(newVisitDate)
  const [newVisitComplaint, setNewVisitComplaint] = useState('')
  const [shareOpen, setShareOpen] = useState(false)
  const [payOpen, setPayOpen] = useState(false)
  const [ibanOpen, setIbanOpen] = useState(false)
  const [discountOpen, setDiscountOpen] = useState(false)
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [editPayment, setEditPayment] = useState<WorkOrderPayment | null>(null)
  const [payments, setPayments] = useState<WorkOrderPayment[]>([])

  const canAssign = !!currentUser && ASSIGNABLE_ROLES.includes(currentUser.role)

  function promptNewVisit() {
    const now = turkeyNowIso()
    initialNewVisitRef.current = now
    setNewVisitDate(now)
    setNewVisitComplaint('')
    setNewVisitOpen(true)
  }

  function confirmNewVisit() {
    const openedAt = openedAtIfChanged(newVisitDate, initialNewVisitRef.current)
    const complaint = newVisitComplaint.trim() || undefined
    setNewVisitOpen(false)
    onOpenNewVisit(complaint, openedAt)
  }

  function handleStatusError(e: unknown) {
    if (e instanceof WorkOrderReopenBlockedError) {
      Alert.alert(t('vehicleDetail.statusChangeFailed'), e.message, [
        { text: t('common.cancelAlt'), style: 'cancel' },
        { text: t('vehicleDetail.openNewService'), onPress: () => promptNewVisit() },
      ])
    } else {
      showError(e)
    }
  }

  const laborTotal = vehicle.laborTotal ?? vehicle.services.reduce((s, i) => s + i.price, 0)
  const partsTotal =
    vehicle.partsTotal ??
    vehicle.products
      .filter((p) => !p.returnedAt)
      .reduce((s, i) => s + i.price * i.quantity, 0)
  const discount = vehicle.discount ?? 0
  const total = vehicle.grandTotal ?? Math.max(0, laborTotal + partsTotal - discount)
  const paidTotal = vehicle.paidTotal ?? 0
  const remaining = Math.max(0, Math.round((total - paidTotal) * 100) / 100)
  const showPaymentUi =
    vehicle.status === 'tamamlandi' ||
    vehicle.status === 'teslim_edildi' ||
    vehicle.status === 'odeme_tamamlandi' ||
    paidTotal > 0 ||
    payments.length > 0 ||
    discount > 0
  const paymentNotDone =
    vehicle.status !== 'odeme_tamamlandi' && vehicle.status !== 'teslim_edildi'
  const jobSuppliersForPay = useMemo(
    () => jobSupplierPayOptions(vehicle.products),
    [vehicle.products],
  )

  async function reloadPayments() {
    if (!vehicle.workOrderId) return
    try {
      setPayments(await listWorkOrderPayments(vehicle.workOrderId))
    } catch {
      setPayments([])
    }
  }

  useEffect(() => {
    reloadPayments()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vehicle.workOrderId, vehicle.paidTotal, vehicle.grandTotal, vehicle.discount])

  async function applyStatus(s: JobStatus) {
    try {
      if (s !== 'islemde') {
        await onSetStatus(s)
        return
      }
      if (canAssign) {
        setAssignOpen(true)
        return
      }
      await onSetStatus(s, currentUser ? { assignedUserId: currentUser.id } : undefined)
    } catch (e) {
      handleStatusError(e)
    }
  }

  function handleStatusPress(s: JobStatus) {
    if (s === vehicle.status) return

    if (s === 'odeme_tamamlandi' && remaining > 0) {
      Alert.alert(
        t('vehicleDetail.remainingBalanceTitle'),
        t('vehicleDetail.markPaidPrompt', { amount: formatCurrency(remaining) }),
        [
          { text: t('common.cancelAlt'), style: 'cancel' },
          {
            text: t('common.yes'),
            style: 'destructive',
            onPress: () => {
              void applyStatus('odeme_tamamlandi')
            },
          },
        ],
      )
      return
    }

    if (s === 'teslim_edildi' && (paymentNotDone || remaining > 0)) {
      const detail =
        remaining > 0
          ? t('vehicleDetail.paymentRemainRecommend', { amount: formatCurrency(remaining) })
          : t('vehicleDetail.paymentNotCompleteRecommend')
      Alert.alert(t('vehicleDetail.paymentNotReceived'), `${detail}\n\n${t('vehicleDetail.deliverAnyway')}`, [
        { text: t('common.cancelAlt'), style: 'cancel' },
        {
          text: t('vehicleDetail.deliverAnywayBtn'),
          style: 'destructive',
          onPress: () => {
            void applyStatus('teslim_edildi')
          },
        },
      ])
      return
    }
    void applyStatus(s)
  }

  function handleShare() {
    setShareOpen(true)
  }

  async function afterPaymentRecorded(grandTotal: number, paid: number) {
    const rem = Math.max(0, Math.round((grandTotal - paid) * 100) / 100)
    if (rem > 0) return
    if (vehicle.status !== 'tamamlandi') return
    try {
      await onSetStatus('odeme_tamamlandi')
    } catch (e) {
      handleStatusError(e)
    }
  }

  // Tamamen ödenmiş ama durum hâlâ "tamamlandi" kaldıysa otomatik ilerlet
  useEffect(() => {
    if (vehicle.status !== 'tamamlandi' || remaining > 0) return
    void onSetStatus('odeme_tamamlandi').catch(() => {
      /* kullanıcı Durumu düzelt ile devam edebilir */
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vehicle.status, remaining])

  return (
    <View className="flex-1">
      <KeyboardAwareScrollView
        className="flex-1"
        stickyHeaderIndices={[2]}
        basePaddingBottom={32}
        showsVerticalScrollIndicator={false}
      >
        <View className="mx-4 mt-4 rounded-3xl border border-border bg-card px-4 py-4" style={cardShadow}>
          <View className="flex-row items-center justify-between gap-3">
            <View className="flex-row items-center gap-2">
              <View className="rounded-lg bg-foreground px-3 py-1.5">
                <Text className="font-mono text-base font-bold tracking-wide text-background">
                  {vehicle.plate}
                </Text>
              </View>
              {vehicle.visitNumber != null && vehicle.visitNumber > 1 ? (
                <View className="rounded-md bg-secondary px-2.5 py-1.5">
                  <Text className="text-xs font-extrabold text-secondary-foreground">
                    {vehicle.visitNumber}. kez
                  </Text>
                </View>
              ) : null}
            </View>
            <Pressable
              onPress={handleShare}
              className="h-11 w-11 items-center justify-center rounded-xl bg-secondary"
            >
              <Share2 size={18} color={colors.secondaryForeground} />
            </Pressable>
          </View>

          <Text className="mt-3 text-2xl font-extrabold tracking-tight text-foreground">
            {vehicle.brand} {vehicle.model}
          </Text>
          <Text className="text-sm text-muted-foreground">
            {vehicle.year} · {vehicle.color} · {fuelLabel(vehicle.fuel)}
          </Text>

          <StatusStepper
            status={vehicle.status}
            onSelectStatus={(s) => handleStatusPress(s)}
          />

          {/* Duruma göre ana işlem butonu */}
          {vehicle.status === 'bekliyor' ? (
            <View className="mt-3 gap-2">
              <Pressable
                onPress={() => handleStatusPress('islemde')}
                className="h-12 flex-row items-center justify-center gap-2 rounded-xl bg-accent active:opacity-90"
              >
                <PlayCircle size={18} color={colors.accentForeground} />
                <Text className="text-sm font-extrabold text-accent-foreground">{t('vehicleDetail.takeJob')}</Text>
              </Pressable>
              {onDeleteWaiting ? (
                <Pressable
                  onPress={() => setDeleteOpen(true)}
                  className="h-12 flex-row items-center justify-center gap-2 rounded-xl border-2 border-destructive/40 bg-destructive/10 active:opacity-90"
                >
                  <Trash2 size={18} color={colors.destructive} />
                  <Text className="text-sm font-extrabold text-destructive">{t('vehicleDetail.deleteRecord')}</Text>
                </Pressable>
              ) : null}
            </View>
          ) : null}

          {vehicle.status === 'islemde' ? (
            <Pressable
              onPress={() => handleStatusPress('tamamlandi')}
              className="mt-3 h-12 flex-row items-center justify-center gap-2 rounded-xl bg-chart-4 active:opacity-90"
            >
              <Check size={18} color="#fff" />
              <Text className="text-sm font-extrabold text-white">{t('vehicleDetail.completeJob')}</Text>
            </Pressable>
          ) : null}

          {vehicle.status === 'tamamlandi' && remaining > 0 ? (
            <Pressable
              onPress={() => setPayOpen(true)}
              className="mt-3 h-12 flex-row items-center justify-center gap-2 rounded-xl bg-primary active:opacity-90"
            >
              <Banknote size={18} color={colors.primaryForeground} />
              <Text className="text-sm font-extrabold text-primary-foreground">
                {t('vehicleDetail.collect')} · {formatCurrency(remaining)}
              </Text>
            </Pressable>
          ) : null}

          {vehicle.status === 'tamamlandi' && remaining <= 0 ? (
            <Pressable
              onPress={() => handleStatusPress('odeme_tamamlandi')}
              className="mt-3 h-12 flex-row items-center justify-center gap-2 rounded-xl bg-chart-4 active:opacity-90"
            >
              <Banknote size={18} color="#fff" />
              <Text className="text-sm font-extrabold text-white">{t('vehicleDetail.confirmPayment')}</Text>
            </Pressable>
          ) : null}

          {vehicle.status === 'odeme_tamamlandi' ? (
            <Pressable
              onPress={() => handleStatusPress('teslim_edildi')}
              className="mt-3 h-12 flex-row items-center justify-center gap-2 rounded-xl bg-accent active:opacity-90"
            >
              <Check size={18} color={colors.accentForeground} />
              <Text className="text-sm font-extrabold text-accent-foreground">
                {t('vehicleDetail.deliver')}
              </Text>
            </Pressable>
          ) : null}

          {vehicle.status === 'teslim_edildi' ? (
            <Pressable
              onPress={promptNewVisit}
              className="mt-3 h-12 flex-row items-center justify-center gap-2 rounded-xl bg-primary active:opacity-90"
            >
              <CalendarPlus size={18} color={colors.primaryForeground} />
              <Text className="text-sm font-extrabold text-primary-foreground">
                {t('vehicleDetail.newService')}
              </Text>
            </Pressable>
          ) : null}

          {showPaymentUi && (
            <View className="mt-3 rounded-2xl border border-border bg-secondary/60 px-3 py-3">
              <View className="flex-row items-center justify-between">
                <Text className="text-sm font-semibold text-muted-foreground">
                  {t('vehicleDetail.remainingAmount')}
                </Text>
                <Text className="text-base font-extrabold text-foreground">
                  {formatCurrency(remaining)}
                </Text>
              </View>

              {/* Birincil tahsilat yalnızca durum CTA'sı tamamlandi değilken burada */}
              {remaining > 0 && vehicle.status !== 'tamamlandi' ? (
                <Pressable
                  onPress={() => setPayOpen(true)}
                  className="mt-2.5 h-12 flex-row items-center justify-center gap-2 rounded-xl bg-primary active:opacity-90"
                >
                  <Banknote size={17} color={colors.primaryForeground} />
                  <Text className="text-sm font-extrabold text-primary-foreground">
                    {t('vehicleDetail.collect')}
                  </Text>
                </Pressable>
              ) : null}

              <View className="mt-2.5 flex-row gap-2">
                <Pressable
                  onPress={() => setDiscountOpen(true)}
                  className="h-12 flex-1 flex-row items-center justify-center gap-2 rounded-xl border-2 border-border bg-card active:opacity-90"
                >
                  <Text className="text-sm font-extrabold text-foreground">
                    {t('vehicleDetail.discount')}
                  </Text>
                </Pressable>
                <Pressable
                  onPress={() => setIbanOpen(true)}
                  className="h-12 flex-1 flex-row items-center justify-center gap-2 rounded-xl border-2 border-border bg-card active:opacity-90"
                >
                  <Landmark size={17} color={colors.foreground} />
                  <Text className="text-sm font-extrabold text-foreground">IBAN</Text>
                </Pressable>
              </View>

              {(paidTotal > 0 || payments.length > 0) && (
                <View className="mt-3 border-t border-border pt-3">
                  <View className="mb-2 flex-row items-center justify-between">
                    <Text className="text-xs font-bold uppercase tracking-wide text-muted-foreground">
                      {t('vehicleDetail.payments')}
                    </Text>
                    <Text className="text-xs font-semibold text-muted-foreground">
                      {t('vehicleDetail.paidLabel', { amount: formatCurrency(paidTotal) })}
                    </Text>
                  </View>
                  {payments.length === 0 ? (
                    <Text className="text-xs text-muted-foreground">
                      {t('vehicleDetail.paymentsLoadError')}
                    </Text>
                  ) : (
                    <View className="gap-2">
                      {payments.map((p) => (
                        <PaymentRow
                          key={p.id}
                          payment={p}
                          onEdit={() => setEditPayment(p)}
                          onDelete={() => {
                            Alert.alert(
                              t('vehicleDetail.deletePayment'),
                              t('vehicleDetail.deletePaymentBody', { amount: formatCurrency(p.amount) }),
                              [
                                { text: t('common.cancelAlt'), style: 'cancel' },
                                {
                                  text: t('common.delete'),
                                  style: 'destructive',
                                  onPress: () => {
                                    onDeletePayment(p.id)
                                      .then((r) => {
                                        reloadPayments()
                                        return afterPaymentRecorded(r.grandTotal, r.paidTotal)
                                      })
                                      .catch(showError)
                                  },
                                },
                              ],
                            )
                          }}
                        />
                      ))}
                    </View>
                  )}
                </View>
              )}
            </View>
          )}

          {vehicle.assignedTo ? (
            <View className="mt-2.5 flex-row items-center gap-1.5">
              <User size={13} color={colors.mutedForeground} />
              <Text className="text-xs font-semibold text-muted-foreground">
                {t('vehicleDetail.assignedTo', { name: vehicle.assignedTo })}
              </Text>
            </View>
          ) : null}
        </View>

        <View className="bg-background px-5 pt-3">
          <StatusTimeline workOrderId={vehicle.workOrderId} />
        </View>

        <View className="bg-background px-3 pt-3" style={{ marginTop: -8 }}>
          <View className="flex-row gap-1 rounded-2xl bg-secondary p-1">
            {detailTabs().map((tabItem) => {
              const active = tab === tabItem.key
              return (
                <Pressable
                  key={tabItem.key}
                  onPress={() => setTab(tabItem.key)}
                  className={cn('flex-1 rounded-xl py-2.5', active && 'bg-card')}
                  style={active ? cardShadow : undefined}
                >
                  <Text
                    className={cn(
                      'text-center text-sm font-bold',
                      active ? 'text-foreground' : 'text-muted-foreground',
                    )}
                  >
                    {tabItem.label}
                  </Text>
                </Pressable>
              )
            })}
          </View>
        </View>

        <View className="px-5 py-5">
          {tab === 'bilgiler' && (
            <InfoTab vehicle={vehicle} onUpdateVehicle={onUpdateVehicle} />
          )}
          {tab === 'sikayet' && (
            <ComplaintTab
              vehicle={vehicle}
              onAdd={onAddComplaint}
              onUpdate={onUpdateComplaint}
              onDelete={onDeleteComplaint}
            />
          )}
          {tab === 'islem' && (
            <ServiceTab
              vehicle={vehicle}
              catalog={serviceCatalog}
              categories={serviceCategories}
              onAdd={onAddService}
              onUpdate={onUpdateService}
              onDelete={onDeleteService}
            />
          )}
          {tab === 'urun' && (
            <ProductTab
              vehicle={vehicle}
              onAdd={onAddProduct}
              onUpdate={onUpdateProduct}
              onDelete={onDeleteProduct}
              onReturnToSupplier={onReturnProductToSupplier}
            />
          )}
        </View>

        {(vehicle.services.length > 0 || vehicle.products.length > 0) && (
          <View className="px-5 pb-5">
            <View className="rounded-2xl bg-foreground px-5 py-4">
              <View className="flex-row items-center justify-between">
                <Text className="text-sm font-medium text-background/70">{t('common.labor')}</Text>
                <Text className="text-sm font-bold text-background/90">
                  {formatCurrency(laborTotal)}
                </Text>
              </View>
              <View className="mt-1.5 flex-row items-center justify-between">
                <Text className="text-sm font-medium text-background/70">{t('common.parts')}</Text>
                <Text className="text-sm font-bold text-background/90">
                  {formatCurrency(partsTotal)}
                </Text>
              </View>
              {(discount > 0 || showPaymentUi) && (
                <Pressable
                  onPress={() => setDiscountOpen(true)}
                  className="mt-1.5 flex-row items-center justify-between"
                >
                  <Text className="text-sm font-medium text-background/70">{t('common.discount')}</Text>
                  <Text className="text-sm font-bold text-background/90">
                    {discount > 0 ? `−${formatCurrency(discount)}` : t('common.add')}
                  </Text>
                </Pressable>
              )}
              <View className="mt-2.5 flex-row items-center justify-between border-t border-background/15 pt-2.5">
                <Text className="text-sm font-semibold text-background/80">{t('common.total')}</Text>
                <Text className="text-xl font-extrabold text-background">
                  {formatCurrency(total)}
                </Text>
              </View>
              {(paidTotal > 0 || payments.length > 0) && (
                <>
                  <View className="mt-1.5 flex-row items-center justify-between">
                    <Text className="text-sm font-medium text-background/70">{t('common.paid')}</Text>
                    <Text className="text-sm font-bold text-background/90">
                      {formatCurrency(paidTotal)}
                    </Text>
                  </View>
                  <View className="mt-1.5 flex-row items-center justify-between">
                    <Text className="text-sm font-semibold text-background/80">{t('common.remaining')}</Text>
                    <Text className="text-base font-extrabold text-background">
                      {formatCurrency(remaining)}
                    </Text>
                  </View>
                  {payments.length > 0 && (
                    <View className="mt-3 gap-2 border-t border-background/15 pt-3">
                      {payments.map((p) => (
                        <PaymentRow
                          key={p.id}
                          payment={p}
                          dark
                          onEdit={() => setEditPayment(p)}
                          onDelete={() => {
                            Alert.alert(
                              t('vehicleDetail.deletePayment'),
                              t('vehicleDetail.deletePaymentBody', { amount: formatCurrency(p.amount) }),
                              [
                                { text: t('common.cancelAlt'), style: 'cancel' },
                                {
                                  text: t('common.delete'),
                                  style: 'destructive',
                                  onPress: () => {
                                    onDeletePayment(p.id)
                                      .then((r) => {
                                        reloadPayments()
                                        return afterPaymentRecorded(r.grandTotal, r.paidTotal)
                                      })
                                      .catch(showError)
                                  },
                                },
                              ],
                            )
                          }}
                        />
                      ))}
                    </View>
                  )}
                </>
              )}
            </View>
          </View>
        )}
      </KeyboardAwareScrollView>

      <AssignmentModal
        visible={assignOpen}
        staff={staff}
        currentUser={currentUser}
        onCancel={() => setAssignOpen(false)}
        onConfirm={(assignment) => {
          setAssignOpen(false)
          onSetStatus('islemde', assignment).catch(handleStatusError)
        }}
      />

      <ShareSheet
        visible={shareOpen}
        vehicle={vehicle}
        onClose={() => setShareOpen(false)}
      />

      <AppSheet
        visible={newVisitOpen}
        onClose={() => setNewVisitOpen(false)}
        title={t('vehicleDetail.newService')}
        subtitle={t('vehicleDetail.newServiceSubtitle', { plate: vehicle.plate })}
      >
        <View className="gap-3">
          <ArrivalDateField value={newVisitDate} onChange={setNewVisitDate} />
          <TextArea
            label={t('vehicleDetail.complaintOptional')}
            value={newVisitComplaint}
            onChange={setNewVisitComplaint}
            rows={3}
            placeholder={t('vehicleDetail.newServicePlaceholder')}
          />
          <Pressable
            onPress={confirmNewVisit}
            className="h-12 items-center justify-center rounded-2xl bg-accent active:opacity-90"
          >
            <Text className="text-sm font-extrabold text-accent-foreground">{t('vehicleDetail.openBtn')}</Text>
          </Pressable>
          <SheetCancelButton onPress={() => setNewVisitOpen(false)} />
        </View>
      </AppSheet>

      <AppSheet
        visible={deleteOpen}
        onClose={() => {
          if (!deleting) setDeleteOpen(false)
        }}
        title={t('vehicleDetail.deleteTitle')}
        subtitle={t('vehicleDetail.deleteSubtitle', { plate: vehicle.plate })}
      >
        <Pressable
          disabled={deleting}
          onPress={() => {
            if (!onDeleteWaiting) return
            setDeleting(true)
            void onDeleteWaiting()
              .then(() => setDeleteOpen(false))
              .catch(showError)
              .finally(() => setDeleting(false))
          }}
          className="h-12 items-center justify-center rounded-2xl bg-destructive active:opacity-90"
        >
          <Text className="text-sm font-extrabold text-white">
            {deleting ? t('vehicleDetail.deleting') : t('common.delete')}
          </Text>
        </Pressable>
        <SheetCancelButton onPress={() => setDeleteOpen(false)} />
      </AppSheet>

      <PaymentSheet
        visible={payOpen}
        remaining={remaining}
        maxAmount={remaining}
        jobSuppliers={jobSuppliersForPay}
        onClose={() => setPayOpen(false)}
        onSubmit={async (amount, method, supplierPay) => {
          const result = await onAddPayment(amount, method)
          if (supplierPay) {
            try {
              const pid = result.paymentId
              const desc = pid
                ? t('vehicleDetail.workOrderCollectionDesc', { plate: vehicle.plate, pid })
                : t('vehicleDetail.workOrderCollectionDescNoPid', { plate: vehicle.plate })
              const ledger = await recordSupplierPayment(
                supplierPay.id,
                supplierPay.amount,
                desc,
                supplierPay.method,
              )
              Alert.alert(
                t('alerts.saved'),
                t('vehicleDetail.collectionBreakdown', {
                  cust: formatCurrency(amount),
                  supplier: supplierPay.name,
                  spay: formatCurrency(supplierPay.amount),
                  bal: formatCurrency(ledger.supplier.balance),
                }),
              )
            } catch (e) {
              Alert.alert(
                t('vehicleDetail.collectionOk'),
                t('vehicleDetail.collectionPartialFail', {
                  detail: e instanceof Error ? e.message : t('alerts.tryAgain'),
                }),
              )
            }
          }
          setPayOpen(false)
          await reloadPayments()
          await afterPaymentRecorded(result.grandTotal, result.paidTotal)
        }}
      />

      <PaymentSheet
        visible={!!editPayment}
        remaining={remaining}
        maxAmount={
          Math.round((remaining + (editPayment?.amount ?? 0)) * 100) / 100
        }
        initialAmount={editPayment?.amount}
        initialMethod={
          editPayment?.method === 'kart' || editPayment?.method === 'havale'
            ? editPayment.method
            : 'nakit'
        }
        mode="edit"
        onClose={() => setEditPayment(null)}
        onSubmit={async (amount, method) => {
          if (!editPayment) return
          const result = await onUpdatePayment(editPayment.id, amount, method)
          setEditPayment(null)
          await reloadPayments()
          await afterPaymentRecorded(result.grandTotal, result.paidTotal)
        }}
      />

      <DiscountSheet
        visible={discountOpen}
        current={discount}
        maxAmount={laborTotal + partsTotal}
        onClose={() => setDiscountOpen(false)}
        onSubmit={async (amount) => {
          const result = await onUpdateDiscount(amount)
          setDiscountOpen(false)
          await afterPaymentRecorded(result.grandTotal, result.paidTotal)
        }}
      />

      <IbanShareSheet
        visible={ibanOpen}
        vehicle={vehicle}
        amount={remaining > 0 ? remaining : total}
        onClose={() => setIbanOpen(false)}
      />
    </View>
  )
}

function StatusStepper({
  status,
  onSelectStatus,
}: {
  status: JobStatus
  onSelectStatus: (s: JobStatus) => void
}) {
  const activeIdx = statusStepIndex(status)
  return (
    <View className="mt-4 rounded-2xl border border-border bg-secondary/50 px-2.5 py-2.5">
      <Text className="mb-2 text-[11px] font-bold uppercase tracking-wide text-muted-foreground">
        {t('vehicleDetail.status')} · {STATUS_LABELS[status]}
      </Text>
      <View className="flex-row items-center">
        {statusSteps().map((step, i) => {
          const done = i < activeIdx
          const active = i === activeIdx
          return (
            <View key={step.key} className="min-w-0 flex-1 flex-row items-center">
              <Pressable
                onPress={() => onSelectStatus(step.key)}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                className="min-w-0 flex-1 items-center active:opacity-80"
              >
                <View
                  className={cn(
                    'h-8 w-8 items-center justify-center rounded-full',
                    active ? 'bg-primary' : done ? 'bg-chart-4' : 'bg-border',
                  )}
                >
                  {done ? (
                    <Check size={14} color="#fff" strokeWidth={3} />
                  ) : (
                    <Text
                      className={cn(
                        'text-[11px] font-extrabold',
                        active ? 'text-primary-foreground' : 'text-muted-foreground',
                      )}
                    >
                      {i + 1}
                    </Text>
                  )}
                </View>
                <Text
                  className={cn(
                    'mt-1 text-center text-[10px] font-bold',
                    active ? 'text-primary' : done ? 'text-foreground' : 'text-muted-foreground',
                  )}
                  numberOfLines={1}
                >
                  {step.short}
                </Text>
              </Pressable>
              {i < STATUS_STEP_KEYS.length - 1 ? (
                <View
                  className={cn('mb-4 h-0.5 w-1.5', i < activeIdx ? 'bg-chart-4' : 'bg-border')}
                />
              ) : null}
            </View>
          )
        })}
      </View>
    </View>
  )
}

function ShareSheet({
  visible,
  vehicle,
  onClose,
}: {
  visible: boolean
  vehicle: Vehicle
  onClose: () => void
}) {
  return (
    <AppSheet
      visible={visible}
      onClose={onClose}
      title={t('vehicleDetail.shareTitle')}
      subtitle={t('vehicleDetail.shareSubtitle', { plate: vehicle.plate })}
    >
      <SheetActionList
        onClose={onClose}
        actions={[
          {
            key: 'whatsapp',
            label: t('vehicleDetail.shareWhatsapp'),
            description: t('vehicleDetail.shareWhatsappDesc'),
            icon: MessageCircle,
            tone: 'accent',
            onPress: () => shareViaWhatsApp(vehicle),
          },
          {
            key: 'text',
            label: t('vehicleDetail.shareDetail'),
            description: t('vehicleDetail.shareDetailDesc'),
            icon: Share2,
            tone: 'primary',
            onPress: () => shareAsText(vehicle),
          },
          {
            key: 'pdf',
            label: t('vehicleDetail.sharePdf'),
            description: t('vehicleDetail.sharePdfDesc'),
            icon: FileText,
            tone: 'primary',
            onPress: () => {
              void sharePdf(vehicle)
            },
          },
        ]}
      />
      <SheetCancelButton onPress={onClose} />
    </AppSheet>
  )
}

function StatusTimeline({ workOrderId }: { workOrderId: string }) {
  const [open, setOpen] = useState(false)
  const [loading, setLoading] = useState(false)
  const [loaded, setLoaded] = useState(false)
  const [entries, setEntries] = useState<StatusHistoryEntry[]>([])

  function toggle() {
    const next = !open
    setOpen(next)
    if (next && !loaded) {
      setLoading(true)
      getWorkOrderHistory(workOrderId)
        .then((rows) => {
          setEntries(rows)
          setLoaded(true)
        })
        .catch(() => setEntries([]))
        .finally(() => setLoading(false))
    }
  }

  return (
    <View className="mb-1 rounded-2xl border border-border bg-card">
      <Pressable
        onPress={toggle}
        className="flex-row items-center justify-between px-4 py-3"
      >
        <View className="flex-row items-center gap-2">
          <History size={16} color={colors.primary} />
          <Text className="text-sm font-bold text-foreground">{t('vehicleDetail.timeline')}</Text>
        </View>
        {open ? (
          <ChevronUp size={18} color={colors.mutedForeground} />
        ) : (
          <ChevronDown size={18} color={colors.mutedForeground} />
        )}
      </Pressable>
      {open && (
        <View className="border-t border-border px-4 pb-3 pt-2">
          {loading ? (
            <ActivityIndicator color={colors.primary} />
          ) : entries.length === 0 ? (
            <Text className="py-2 text-xs text-muted-foreground">
              {t('vehicleDetail.noStatusChanges')}
            </Text>
          ) : (
            entries.map((e, i) => (
              <View
                key={e.id}
                className={cn('flex-row items-center justify-between py-2', i > 0 && 'border-t border-border')}
              >
                <View className="flex-1">
                  <Text className="text-sm font-semibold text-foreground">
                    {e.oldStatus ? `${STATUS_LABELS[mapHistoryStatus(e.oldStatus)]} → ` : ''}
                    {STATUS_LABELS[mapHistoryStatus(e.newStatus)]}
                  </Text>
                  {e.changedByName ? (
                    <Text className="text-xs text-muted-foreground">{e.changedByName}</Text>
                  ) : null}
                </View>
                <Text className="text-xs font-medium text-muted-foreground">
                  {formatDate(e.changedAt)} {formatTime(e.changedAt)}
                </Text>
              </View>
            ))
          )}
        </View>
      )}
    </View>
  )
}

function mapHistoryStatus(raw: string): JobStatus {
  if (raw === 'islemde') return 'islemde'
  if (raw === 'teslim_edildi') return 'teslim_edildi'
  if (raw === 'odeme_tamamlandi') return 'odeme_tamamlandi'
  if (raw === 'tamamlandi') return 'tamamlandi'
  return 'bekliyor'
}

function PaymentRow({
  payment,
  onEdit,
  onDelete,
  dark = false,
}: {
  payment: WorkOrderPayment
  onEdit: () => void
  onDelete: () => void
  dark?: boolean
}) {
  return (
    <View
      className={
        dark
          ? 'rounded-xl bg-background/10 px-3 py-2.5'
          : 'rounded-xl border border-border bg-card px-3 py-2.5'
      }
    >
      <View className="flex-row items-start justify-between gap-2">
        <View className="min-w-0 flex-1">
          <Text
            className={
              dark
                ? 'text-sm font-bold text-background'
                : 'text-sm font-bold text-foreground'
            }
          >
            {formatCurrency(payment.amount)}
            <Text className={dark ? 'font-medium text-background/70' : 'font-medium text-muted-foreground'}>
              {' · '}
              {payMethodLabel(payment.method)}
            </Text>
          </Text>
          <Text className={dark ? 'mt-0.5 text-xs text-background/60' : 'mt-0.5 text-xs text-muted-foreground'}>
            {formatDateTime(payment.paidAt)}
          </Text>
        </View>
      </View>
      <View className="mt-2 flex-row gap-2">
        <Pressable
          onPress={onEdit}
          className={
            dark
              ? 'h-9 flex-1 flex-row items-center justify-center gap-1.5 rounded-lg bg-background/15'
              : 'h-9 flex-1 flex-row items-center justify-center gap-1.5 rounded-lg bg-secondary'
          }
        >
          <Pencil size={14} color={dark ? colors.background : colors.secondaryForeground} />
          <Text
            className={
              dark
                ? 'text-xs font-bold text-background'
                : 'text-xs font-bold text-secondary-foreground'
            }
          >
            {t('common.edit')}
          </Text>
        </Pressable>
        <Pressable
          onPress={onDelete}
          className={
            dark
              ? 'h-9 flex-1 flex-row items-center justify-center gap-1.5 rounded-lg bg-destructive/40'
              : 'h-9 flex-1 flex-row items-center justify-center gap-1.5 rounded-lg bg-destructive/10'
          }
        >
          <Trash2 size={14} color={dark ? colors.background : colors.destructive} />
          <Text
            className={
              dark ? 'text-xs font-bold text-background' : 'text-xs font-bold text-destructive'
            }
          >
            {t('common.delete')}
          </Text>
        </Pressable>
      </View>
    </View>
  )
}

const PAY_METHOD_KEYS = ['nakit', 'kart', 'havale'] as const

function payMethods(): { key: (typeof PAY_METHOD_KEYS)[number]; label: string }[] {
  return PAY_METHOD_KEYS.map((key) => ({ key, label: payMethodLabel(key) }))
}

type JobSupplierPayOption = {
  id: string
  name: string
  suggestAmount: number
}

const EMPTY_JOB_SUPPLIERS: JobSupplierPayOption[] = []

/** İş emrindeki dışarıdan ürünlerden tedarikçi bazlı alış toplamı. */
function jobSupplierPayOptions(products: ProductItem[]): JobSupplierPayOption[] {
  const map = new Map<string, JobSupplierPayOption>()
  for (const p of products) {
    if (p.source !== 'disaridan' || !p.supplierId || p.returnedAt) continue
    const cost = Math.round((p.purchasePrice ?? 0) * p.quantity * 100) / 100
    const prev = map.get(p.supplierId)
    if (prev) {
      prev.suggestAmount = Math.round((prev.suggestAmount + cost) * 100) / 100
    } else {
      map.set(p.supplierId, {
        id: p.supplierId,
        name: p.supplierName?.trim() || t('vehicleDetail.supplierDefault'),
        suggestAmount: cost,
      })
    }
  }
  return [...map.values()].sort((a, b) => a.name.localeCompare(b.name, 'tr'))
}

/** "Tedarikçiye de öde" açıkken müşteriden alınan / tedarikçiye aktarılan tutarı
 *  açıkça gösterir — tutar yalnızca tedarikçi alanından değiştirilirse (üstteki
 *  "Müşteriden alınan" alanı dokunulmadan kalırsa) farkın işletmede kaldığını
 *  netleştirip yanlışlıkla tam bakiye tahsil edilmiş gibi görünmesini engeller. */
function SupplierSplitSummary({
  customerAmount,
  supplierAmount,
  supplierName,
}: {
  customerAmount: string
  supplierAmount: string
  supplierName?: string
}) {
  const custVal = Number(String(customerAmount).replace(',', '.')) || 0
  const supVal = Number(String(supplierAmount).replace(',', '.')) || 0
  const leftover = Math.round((custVal - supVal) * 100) / 100
  const name = supplierName ?? t('vehicleDetail.supplierFallback')

  return (
    <View className="mt-1 gap-1 rounded-xl border border-border bg-card px-3 py-2.5">
      <Text className="text-xs text-muted-foreground">
        {t('vehicleDetail.splitCollectLine', {
          cust: formatCurrency(custVal),
          sup: formatCurrency(supVal),
          name,
        })}
      </Text>
      {leftover > 0.005 ? (
        <Text className="text-xs font-bold text-amber-600">
          {t('vehicleDetail.splitLeftoverShop', { amount: formatCurrency(leftover) })}
        </Text>
      ) : leftover < -0.005 ? (
        <Text className="text-xs font-bold text-destructive">
          {t('vehicleDetail.splitSupplierOver', { amount: formatCurrency(-leftover) })}
        </Text>
      ) : null}
    </View>
  )
}

function PaymentSheet({
  visible,
  remaining,
  maxAmount,
  onClose,
  onSubmit,
  initialAmount,
  initialMethod,
  mode = 'collect',
  jobSuppliers = EMPTY_JOB_SUPPLIERS,
}: {
  visible: boolean
  remaining: number
  /** Bu ödemede alınabilecek üst sınır (yeni: kalan; düzenle: kalan + mevcut tutar). */
  maxAmount: number
  onClose: () => void
  onSubmit: (
    amount: number,
    method: 'nakit' | 'kart' | 'havale',
    supplierPay?: { id: string; name: string; amount: number; method: 'nakit' | 'kart' | 'havale' },
  ) => Promise<void>
  initialAmount?: number
  initialMethod?: 'nakit' | 'kart' | 'havale'
  mode?: 'collect' | 'edit'
  /** Tahsilatta birlikte kaydedilebilecek tedarikçi ödemeleri (sadece yeni tahsilat). */
  jobSuppliers?: JobSupplierPayOption[]
}) {
  const isEdit = mode === 'edit'
  const sheetTitle = isEdit ? t('vehicleDetail.editPayment') : t('vehicleDetail.collect')
  const [amount, setAmount] = useState('')
  const [method, setMethod] = useState<'nakit' | 'kart' | 'havale'>('nakit')
  const [busy, setBusy] = useState(false)
  const [paySupplierAlso, setPaySupplierAlso] = useState(false)
  const [supplierId, setSupplierId] = useState<string | undefined>()
  const [supplierAmount, setSupplierAmount] = useState('')
  const [supplierMethod, setSupplierMethod] = useState<'nakit' | 'kart' | 'havale'>('nakit')
  /** Tedarikçi tutarı elle değiştirildiyse müşteri tutarıyla senkron kesilir. */
  const [supplierAmountTouched, setSupplierAmountTouched] = useState(false)
  /** Müşteri tutarı elle değiştirildiyse tedarikçi tutarıyla senkron kesilir. */
  const [customerAmountTouched, setCustomerAmountTouched] = useState(false)
  const cap = Math.max(0, Math.round(maxAmount * 100) / 100)
  const canOfferSupplier = !isEdit && jobSuppliers.length > 0
  const selectedSupplier = jobSuppliers.find((s) => s.id === supplierId) ?? jobSuppliers[0]

  function supplierDefaultFor(customerAmountStr: string, supplier?: JobSupplierPayOption) {
    const cust = Number(String(customerAmountStr).replace(',', '.')) || 0
    const suggest = Math.max(0, supplier?.suggestAmount ?? 0)
    // Tedarikçi varsayılanı = bu işteki alış borcu; müşteri tahsilatını aşmasın.
    const val = Math.min(suggest > 0 ? suggest : cust, cust > 0 ? cust : suggest)
    return val > 0 ? String(Math.round(val * 100) / 100) : ''
  }

  /** "Tedarikçiye de öde" açıkken müşteri varsayılanı = min(kalan, alış borcu).
   *  Böylece 20.000 alış varken 22.850 kalanın tamamı tahsil edilmez. */
  function customerDefaultWithSupplier(remainingSeed: number, supplier?: JobSupplierPayOption) {
    const suggest = Math.max(0, supplier?.suggestAmount ?? 0)
    const base = Math.max(0, remainingSeed)
    const val = suggest > 0 ? Math.min(base, suggest) : base
    return val > 0 ? String(Math.round(val * 100) / 100) : ''
  }

  const wasVisibleRef = useRef(false)
  useEffect(() => {
    // Alanları yalnızca sheet kapalıyken açılırken sıfırla. Sheet açıkken
    // parent'ın tekrar render olması (ör. remaining/jobSuppliers referansı
    // değişmesi) kullanıcının yazdığı/sildiği tutarı geri sıfırlamamalı —
    // aksi halde "Ödemeyi Düzenle" alanında rakam silinemiyor gibi görünür.
    if (visible && !wasVisibleRef.current) {
      const seed = initialAmount ?? (remaining > 0 ? remaining : 0)
      const capped = Math.min(seed, cap)
      const first = jobSuppliers[0]
      const autoSupplier =
        !isEdit && jobSuppliers.some((s) => s.suggestAmount > 0)
      const seedStr = autoSupplier
        ? customerDefaultWithSupplier(capped, first)
        : capped > 0
          ? String(capped)
          : ''
      setAmount(seedStr)
      setMethod(initialMethod ?? 'nakit')
      setBusy(false)
      setSupplierAmountTouched(false)
      setCustomerAmountTouched(false)
      setPaySupplierAlso(autoSupplier)
      setSupplierId(first?.id)
      // Varsayılan tedarikçi ödemesi = alış borcu (müşteri kalanının tamamı değil)
      setSupplierAmount(supplierDefaultFor(seedStr, first))
      setSupplierMethod(initialMethod ?? 'nakit')
    }
    wasVisibleRef.current = visible
  }, [visible, remaining, initialAmount, initialMethod, cap, jobSuppliers, isEdit])

  function handleCustomerAmountChange(v: string) {
    setCustomerAmountTouched(true)
    setAmount(v)
    if (paySupplierAlso && !supplierAmountTouched) {
      setSupplierAmount(supplierDefaultFor(v, selectedSupplier))
    }
  }

  function handleSupplierAmountChange(v: string) {
    setSupplierAmountTouched(true)
    setSupplierAmount(v)
    // Müşteri tutarı elle dokunulmadıysa tedarikçi tutarıyla hizala (kalanı aşma)
    if (!customerAmountTouched) {
      const sVal = Number(String(v).replace(',', '.')) || 0
      if (sVal > 0) {
        setAmount(String(Math.min(cap, Math.round(sVal * 100) / 100)))
      }
    }
  }

  function pickSupplier(id: string) {
    setSupplierId(id)
    const next = jobSuppliers.find((s) => s.id === id)
    if (!supplierAmountTouched) {
      const nextSup = customerAmountTouched
        ? supplierDefaultFor(amount, next)
        : customerDefaultWithSupplier(cap, next)
      setSupplierAmount(nextSup)
      if (!customerAmountTouched) setAmount(nextSup)
    }
  }

  async function submit() {
    const value = Number(String(amount).replace(',', '.'))
    if (!Number.isFinite(value) || value <= 0) {
      Alert.alert(t('alerts.invalidAmount'), t('vehicleDetail.amountOverZero'))
      return
    }
    if (value > cap + 0.001) {
      Alert.alert(
        'Tutar fazla',
        t('vehicleDetail.amountOverCap', { cap: formatCurrency(cap) }),
      )
      return
    }

    let supplierPay:
      | { id: string; name: string; amount: number; method: 'nakit' | 'kart' | 'havale' }
      | undefined
    if (canOfferSupplier && paySupplierAlso && selectedSupplier) {
      const sVal = Number(String(supplierAmount).replace(',', '.'))
      if (!Number.isFinite(sVal) || sVal <= 0) {
        Alert.alert(t('vehicleDetail.supplierAmountTitle'), t('vehicleDetail.supplierAmountBody'))
        return
      }
      supplierPay = {
        id: selectedSupplier.id,
        name: selectedSupplier.name,
        amount: Math.round(sVal * 100) / 100,
        method: supplierMethod,
      }
    }

    setBusy(true)
    try {
      await onSubmit(Math.round(value * 100) / 100, method, supplierPay)
    } catch (e) {
      showError(e)
    } finally {
      setBusy(false)
    }
  }

  return (
    <AppSheet
      visible={visible}
      onClose={onClose}
      title={sheetTitle}
      subtitle={
        isEdit
          ? t('vehicleDetail.paymentMaxSubtitle', { cap: formatCurrency(cap) })
          : t('vehicleDetail.paymentRemainSubtitle', { remaining: formatCurrency(remaining) })
      }
    >
      <TextField
        label={t('vehicleDetail.customerCollected')}
        value={amount}
        onChange={handleCustomerAmountChange}
        inputMode="numeric"
        placeholder="0"
      />
      <Text className="mt-1.5 text-xs text-muted-foreground">
        {t('vehicleDetail.maxCollectHint', { cap: formatCurrency(cap) })}
      </Text>
      <Text className="mb-2 mt-3 text-xs font-bold uppercase tracking-wide text-muted-foreground">
        {t('vehicleDetail.collectionMethod')}
      </Text>
      <View className="flex-row gap-2">
        {payMethods().map((m) => {
          const active = method === m.key
          return (
            <Pressable
              key={m.key}
              onPress={() => {
                setMethod(m.key)
                if (paySupplierAlso) setSupplierMethod(m.key)
              }}
              className={cn(
                'h-11 flex-1 items-center justify-center rounded-xl',
                active ? 'bg-primary' : 'bg-secondary',
              )}
            >
              <Text
                className={cn(
                  'text-sm font-bold',
                  active ? 'text-primary-foreground' : 'text-secondary-foreground',
                )}
              >
                {m.label}
              </Text>
            </Pressable>
          )
        })}
      </View>

      {canOfferSupplier ? (
        <View className="mt-4 rounded-2xl border border-accent/30 bg-accent/10 px-3 py-3">
          <Pressable
            onPress={() => {
              setPaySupplierAlso((v) => {
                const next = !v
                if (next) {
                  // Açılınca varsayılan = alış borcu; müşteri de buna çekilir
                  // (kullanıcı müşteri tutarını elle büyütmediyse).
                  const aligned = customerAmountTouched
                    ? supplierDefaultFor(amount, selectedSupplier)
                    : customerDefaultWithSupplier(cap, selectedSupplier)
                  if (!supplierAmountTouched) setSupplierAmount(aligned)
                  if (!customerAmountTouched) setAmount(aligned)
                  setSupplierMethod(method)
                }
                return next
              })
            }}
            className="flex-row items-center gap-2.5"
          >
            <View
              className={cn(
                'h-5 w-5 items-center justify-center rounded border',
                paySupplierAlso ? 'border-accent bg-accent' : 'border-border bg-card',
              )}
            >
              {paySupplierAlso ? (
                <Check size={12} color={colors.accentForeground} strokeWidth={3} />
              ) : null}
            </View>
            <View className="flex-1">
              <Text className="text-sm font-extrabold text-foreground">{t('vehicleDetail.payAlsoSupplier')}</Text>
              <Text className="mt-0.5 text-xs text-muted-foreground">{t('vehicleDetail.payAlsoSupplierHint')}</Text>
            </View>
            <Truck size={18} color={colors.accent} />
          </Pressable>

          {paySupplierAlso ? (
            <View className="mt-3 gap-2">
              {jobSuppliers.length > 1 ? (
                <View className="gap-1.5">
                  <Text className="text-xs font-bold uppercase tracking-wide text-muted-foreground">
                    {t('common.supplier')}
                  </Text>
                  <View className="gap-1.5">
                    {jobSuppliers.map((s) => {
                      const active = selectedSupplier?.id === s.id
                      return (
                        <Pressable
                          key={s.id}
                          onPress={() => pickSupplier(s.id)}
                          className={cn(
                            'rounded-xl border px-3 py-2.5',
                            active ? 'border-accent bg-card' : 'border-border bg-card/60',
                          )}
                        >
                          <Text
                            className={cn(
                              'text-sm font-bold',
                              active ? 'text-foreground' : 'text-muted-foreground',
                            )}
                          >
                            {s.name}
                          </Text>
                          <Text className="text-xs text-muted-foreground">
                            {t('vehicleDetail.jobDebtHint', { amount: formatCurrency(s.suggestAmount) })}
                          </Text>
                        </Pressable>
                      )
                    })}
                  </View>
                </View>
              ) : selectedSupplier ? (
                <Text className="text-sm font-bold text-foreground">
                  {selectedSupplier.name}
                  <Text className="font-medium text-muted-foreground">
                    {' '}
                    {t('vehicleDetail.thisJobDebt', { amount: formatCurrency(selectedSupplier.suggestAmount) })}
                  </Text>
                </Text>
              ) : null}

              <TextField
                label={t('vehicleDetail.supplierPaid')}
                value={supplierAmount}
                onChange={handleSupplierAmountChange}
                inputMode="numeric"
                placeholder="0"
              />
              <Text className="text-xs text-muted-foreground">{t('vehicleDetail.defaultDebtHint')}</Text>
              <Text className="text-xs font-bold uppercase tracking-wide text-muted-foreground">
                {t('vehicleDetail.supplierPayMethod')}
              </Text>
              <View className="flex-row gap-2">
                {payMethods().map((m) => {
                  const active = supplierMethod === m.key
                  return (
                    <Pressable
                      key={m.key}
                      onPress={() => {
                        setSupplierMethod(m.key)
                        setMethod(m.key)
                      }}
                      className={cn(
                        'h-10 flex-1 items-center justify-center rounded-xl border-2',
                        active ? 'border-accent bg-accent' : 'border-border bg-card',
                      )}
                    >
                      <Text
                        className={cn(
                          'text-xs font-bold',
                          active ? 'text-accent-foreground' : 'text-foreground',
                        )}
                      >
                        {m.label}
                      </Text>
                    </Pressable>
                  )
                })}
              </View>
              <SupplierSplitSummary
                customerAmount={amount}
                supplierAmount={supplierAmount}
                supplierName={selectedSupplier?.name}
              />
            </View>
          ) : null}
        </View>
      ) : null}

      <Pressable
        onPress={submit}
        disabled={busy}
        className="mt-4 h-12 items-center justify-center rounded-xl bg-primary active:opacity-90"
      >
        {busy ? (
          <ActivityIndicator color={colors.primaryForeground} />
        ) : (
          <Text className="text-sm font-extrabold text-primary-foreground">
            {isEdit
              ? t('common.update')
              : paySupplierAlso && canOfferSupplier
                ? t('vehicleDetail.payCollectSupplier')
                : t('common.save')}
          </Text>
        )}
      </Pressable>
      <SheetCancelButton onPress={onClose} />
    </AppSheet>
  )
}

function DiscountSheet({
  visible,
  current,
  maxAmount,
  onClose,
  onSubmit,
}: {
  visible: boolean
  current: number
  maxAmount: number
  onClose: () => void
  onSubmit: (amount: number) => Promise<void>
}) {
  const [amount, setAmount] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (visible) {
      setAmount(current > 0 ? String(current) : '')
      setBusy(false)
    }
  }, [visible, current])

  async function submit() {
    const value = Number(String(amount).replace(',', '.'))
    if (!Number.isFinite(value) || value < 0) {
      Alert.alert(t('alerts.invalidAmount'), t('vehicleDetail.discountMin'))
      return
    }
    if (value > maxAmount) {
      Alert.alert(t('alerts.invalidAmount'), t('vehicleDetail.discountMax', { max: formatCurrency(maxAmount) }))
      return
    }
    setBusy(true)
    try {
      await onSubmit(value)
    } catch (e) {
      showError(e)
    } finally {
      setBusy(false)
    }
  }

  return (
    <AppSheet
      visible={visible}
      onClose={onClose}
      title={t('vehicleDetail.discountTitle')}
      subtitle={t('vehicleDetail.discountMaxSubtitle', { cap: formatCurrency(maxAmount) })}
    >
      <TextField
        label={t('vehicleDetail.discountAmount')}
        value={amount}
        onChange={setAmount}
        inputMode="numeric"
        placeholder="0"
      />
      <Pressable
        onPress={submit}
        disabled={busy}
        className="mt-4 h-12 items-center justify-center rounded-xl bg-primary active:opacity-90"
      >
        {busy ? (
          <ActivityIndicator color={colors.primaryForeground} />
        ) : (
          <Text className="text-sm font-extrabold text-primary-foreground">{t('common.save')}</Text>
        )}
      </Pressable>
      {current > 0 && (
        <Pressable
          onPress={async () => {
            setBusy(true)
            try {
              await onSubmit(0)
            } catch (e) {
              showError(e)
            } finally {
              setBusy(false)
            }
          }}
          disabled={busy}
          className="mt-2 h-11 items-center justify-center rounded-xl bg-secondary"
        >
          <Text className="text-sm font-bold text-secondary-foreground">{t('vehicleDetail.removeDiscount')}</Text>
        </Pressable>
      )}
      <SheetCancelButton onPress={onClose} />
    </AppSheet>
  )
}

function buildIbanShareText(
  info: ShopPaymentInfo,
  vehicle: Vehicle,
  amount: number,
): string {
  const alici = info.accountHolder?.trim() || info.shopName
  const lines = [
    alici ? `${t('vehicleDetail.ibanRecipient')}: ${alici}` : null,
    info.accountHolder?.trim() && info.shopName && info.accountHolder.trim() !== info.shopName
      ? `${t('vehicleDetail.ibanShop')}: ${info.shopName}`
      : null,
    info.bankIban ? `IBAN: ${info.bankIban}` : null,
    info.bankName ? `${t('vehicleDetail.ibanBank')}: ${info.bankName}` : null,
    `${t('vehicleDetail.ibanAmount')}: ${formatCurrency(amount)}`,
    t('vehicleDetail.plateLine', { plate: vehicle.plate }),
    t('vehicleDetail.customerLine', { name: vehicle.customer.name }),
  ]
  return lines.filter(Boolean).join('\n')
}

function IbanShareSheet({
  visible,
  vehicle,
  amount,
  onClose,
}: {
  visible: boolean
  vehicle: Vehicle
  amount: number
  onClose: () => void
}) {
  const [info, setInfo] = useState<ShopPaymentInfo | null>(null)
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    if (!visible) return
    let cancelled = false
    setLoading(true)
    getShopPaymentInfo()
      .then((r) => {
        if (!cancelled) setInfo(r)
      })
      .catch((e) => {
        if (!cancelled) {
          setInfo(null)
          showError(e)
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [visible])

  async function shareText() {
    if (!info?.bankIban) {
      Alert.alert(t('alerts.ibanNotSet'), t('alerts.ibanNotSetBody'))
      return
    }
    const message = buildIbanShareText(info, vehicle, amount)
    try {
      await Share.share({ message })
    } catch {
      Alert.alert(t('alerts.shareUnavailable'), t('vehicleDetail.shareUnavailableDevice'))
    }
  }

  async function shareWhatsApp() {
    if (!info?.bankIban) {
      Alert.alert(t('alerts.ibanNotSet'), t('alerts.ibanNotSetBody'))
      return
    }
    const message = buildIbanShareText(info, vehicle, amount)
    const phone = normalizePhoneForWhatsApp(vehicle.customer.phone)
    const url = `https://wa.me/${phone}?text=${encodeURIComponent(message)}`
    const can = await Linking.canOpenURL(url)
    if (!can) {
      Alert.alert(t('alerts.whatsappFailed'), t('alerts.whatsappMissing'))
      return
    }
    await Linking.openURL(url)
  }

  return (
    <AppSheet
      visible={visible}
      onClose={onClose}
      title={t('vehicleDetail.ibanShare')}
      subtitle={t('vehicleDetail.ibanShareSub', { plate: vehicle.plate })}
    >
      {loading ? (
        <View className="items-center py-6">
          <ActivityIndicator color={colors.primary} />
        </View>
      ) : (
        <>
          {info?.bankIban ? (
            <View className="mb-3 rounded-2xl bg-secondary px-4 py-3">
              <Text className="text-sm font-bold text-foreground">
                {info.accountHolder?.trim() || info.shopName}
              </Text>
              {info.accountHolder?.trim() && info.shopName ? (
                <Text className="mt-0.5 text-xs text-muted-foreground">{info.shopName}</Text>
              ) : null}
              <Text className="mt-1 font-mono text-sm text-foreground">{info.bankIban}</Text>
              {info.bankName ? (
                <Text className="mt-1 text-xs text-muted-foreground">{info.bankName}</Text>
              ) : null}
              <Text className="mt-2 text-sm font-extrabold text-foreground">
                {formatCurrency(amount)}
              </Text>
            </View>
          ) : (
            <Text className="mb-3 text-sm text-muted-foreground">
              {t('vehicleDetail.ibanMissingHome')}
            </Text>
          )}
          <SheetActionList
            onClose={onClose}
            actions={[
              {
                key: 'whatsapp',
                label: t('vehicleDetail.shareWhatsapp'),
                description: t('vehicleDetail.ibanWhatsappDesc'),
                icon: MessageCircle,
                tone: 'accent',
                onPress: () => {
                  void shareWhatsApp()
                },
              },
              {
                key: 'share',
                label: t('vehicleDetail.systemShare'),
                description: t('vehicleDetail.systemShareDesc'),
                icon: Share2,
                tone: 'primary',
                onPress: () => {
                  void shareText()
                },
              },
            ]}
          />
        </>
      )}
    </AppSheet>
  )
}

function AssignmentModal({
  visible,
  staff,
  currentUser,
  onCancel,
  onConfirm,
}: {
  visible: boolean
  staff: StaffMember[]
  currentUser: CurrentUser | null
  onCancel: () => void
  onConfirm: (assignment: { assignedUserId?: string; assignedUserName?: string }) => void
}) {
  const [mode, setMode] = useState<'list' | 'manual'>('list')
  const [selectedId, setSelectedId] = useState(currentUser?.id ?? '')
  const [manualName, setManualName] = useState('')

  useEffect(() => {
    if (!visible) return
    setMode('list')
    setSelectedId(currentUser?.id ?? '')
    setManualName('')
  }, [visible, currentUser?.id])

  function confirm() {
    if (mode === 'manual') {
      if (!manualName.trim()) return
      onConfirm({ assignedUserName: manualName.trim() })
      return
    }
    if (!selectedId) return
    onConfirm({ assignedUserId: selectedId })
  }

  return (
    <AppSheet
      visible={visible}
      onClose={onCancel}
      title={t('vehicleDetail.whoDoesJob')}
      subtitle={t('vehicleDetail.whoDoesJobSub')}
    >
      <View className="flex-row gap-1 rounded-2xl bg-secondary p-1">
        <Pressable
          onPress={() => setMode('list')}
          className={cn('flex-1 rounded-xl py-2.5', mode === 'list' && 'bg-card')}
          style={mode === 'list' ? cardShadow : undefined}
        >
          <Text
            className={cn(
              'text-center text-sm font-bold',
              mode === 'list' ? 'text-foreground' : 'text-muted-foreground',
            )}
          >
            {t('vehicleDetail.pickFromStaff')}
          </Text>
        </Pressable>
        <Pressable
          onPress={() => setMode('manual')}
          className={cn('flex-1 rounded-xl py-2.5', mode === 'manual' && 'bg-card')}
          style={mode === 'manual' ? cardShadow : undefined}
        >
          <Text
            className={cn(
              'text-center text-sm font-bold',
              mode === 'manual' ? 'text-foreground' : 'text-muted-foreground',
            )}
          >
            {t('vehicleDetail.manualEntry')}
          </Text>
        </Pressable>
      </View>

      {mode === 'list' ? (
        <ScrollView className="mt-3 max-h-72">
          {staff.length === 0 ? (
            <Text className="px-2 py-4 text-sm text-muted-foreground">
              {t('vehicleDetail.noStaff')}
            </Text>
          ) : (
            staff.map((member) => {
              const active = member.id === selectedId
              return (
                <Pressable
                  key={member.id}
                  onPress={() => setSelectedId(member.id)}
                  className={cn(
                    'mt-1 flex-row items-center justify-between rounded-2xl border px-3 py-3.5',
                    active ? 'border-primary/40 bg-primary/5' : 'border-transparent',
                  )}
                >
                  <View>
                    <Text
                      className={cn(
                        'text-base font-semibold',
                        active ? 'text-primary' : 'text-foreground',
                      )}
                    >
                      {member.fullName}
                      {member.id === currentUser?.id ? ` (${t('vehicleDetail.selfSuffix')})` : ''}
                    </Text>
                    <Text className="text-xs text-muted-foreground">
                      {roleLabel(member.role)}
                    </Text>
                  </View>
                  {active && <Check size={20} color={colors.primary} strokeWidth={2.5} />}
                </Pressable>
              )
            })
          )}
        </ScrollView>
      ) : (
        <View className="mt-3">
          <TextField
            label="Ad Soyad"
            value={manualName}
            onChange={setManualName}
            placeholder={t('vehicleDetail.staffPlaceholder')}
          />
        </View>
      )}

      <View className="mt-4 flex-row gap-2">
        <SaveButton onPress={confirm} />
        <CancelButton onPress={onCancel} />
      </View>
    </AppSheet>
  )
}


function fuelOptions() {
  return [
    { value: 'benzin', label: fuelOptionLabel('benzin') },
    { value: 'dizel', label: fuelOptionLabel('dizel') },
    { value: 'lpg', label: fuelOptionLabel('lpg') },
    { value: 'elektrik', label: fuelOptionLabel('elektrik') },
    { value: 'hibrit', label: fuelOptionLabel('hibrit') },
    { value: 'diger', label: fuelOptionLabel('diger') },
  ]
}

function fuelLabel(code: string) {
  const mapped = mapFuel(code || '')
  return fuelOptions().find((o) => o.value === mapped)?.label ?? (code || '-')
}

function InfoTab({
  vehicle,
  onUpdateVehicle,
}: {
  vehicle: Vehicle
  onUpdateVehicle: (data: VehicleInfoPayload, opts?: { ruhsatUri?: string }) => Promise<void>
}) {
  const [editing, setEditing] = useState(false)
  const [saving, setSaving] = useState(false)
  const [scanning, setScanning] = useState(false)
  const [scanOpen, setScanOpen] = useState(false)
  const [photosVersion, setPhotosVersion] = useState(0)
  const [ruhsatUri, setRuhsatUri] = useState<string | null>(null)
  const [newRuhsatUri, setNewRuhsatUri] = useState<string | null>(null)

  const [plate, setPlate] = useState(vehicle.plate)
  const [brand, setBrand] = useState(vehicle.brand)
  const [model, setModel] = useState(vehicle.model)
  const [year, setYear] = useState(vehicle.year)
  const [color, setColor] = useState(vehicle.color)
  const [fuel, setFuel] = useState(mapFuel(vehicle.fuel || 'diger'))
  const [chassis, setChassis] = useState(vehicle.chassis)
  const [engineNo, setEngineNo] = useState(vehicle.engineNo)
  const [engineVolume, setEngineVolume] = useState(vehicle.engineVolume)
  const [km, setKm] = useState(vehicle.km)
  const [arrivalDate, setArrivalDate] = useState(() =>
    vehicle.createdAt ? arrivalFromApi(vehicle.createdAt) : turkeyNowIso(),
  )
  const initialArrivalRef = useRef(arrivalDate)

  function startEdit() {
    setPlate(vehicle.plate)
    setBrand(vehicle.brand)
    setModel(vehicle.model)
    setYear(vehicle.year)
    setColor(vehicle.color)
    setFuel(mapFuel(vehicle.fuel || 'diger'))
    setChassis(vehicle.chassis)
    setEngineNo(vehicle.engineNo)
    setEngineVolume(vehicle.engineVolume)
    setKm(vehicle.km)
    const initial = vehicle.createdAt ? arrivalFromApi(vehicle.createdAt) : turkeyNowIso()
    initialArrivalRef.current = initial
    setArrivalDate(initial)
    setRuhsatUri(null)
    setEditing(true)
  }

  function cancelEdit() {
    setEditing(false)
    setRuhsatUri(null)
  }

  async function saveEdit() {
    const missing: string[] = []
    if (!plate.trim()) missing.push(t('vehicleDetail.fillPlate'))
    if (!brand.trim()) missing.push('Marka')
    if (!model.trim()) missing.push('Model')
    if (missing.length > 0) {
      Alert.alert(t('alerts.missingInfo'), t('vehicleDetail.fillRequiredFields', { fields: missing.join(', ') }))
      return
    }
    setSaving(true)
    try {
      await onUpdateVehicle(
        {
          plate,
          brand,
          model,
          year,
          color,
          fuel,
          chassis,
          engineNo,
          engineVolume,
          km,
          openedAt: openedAtIfChanged(arrivalDate, initialArrivalRef.current),
          workOrderId: vehicle.workOrderId,
        },
        ruhsatUri ? { ruhsatUri } : undefined,
      )
      setEditing(false)
      setRuhsatUri(null)
      setPhotosVersion((n) => n + 1)
    } catch {
      /* hata service-app içinde gösterilir */
    } finally {
      setSaving(false)
    }
  }

  async function addRuhsatPhoto(uri: string) {
    const ok = await attachPhotoAfterSave(vehicle.workOrderId, uri, 'ruhsat')
    if (ok) {
      setNewRuhsatUri(null)
      setPhotosVersion((n) => n + 1)
    }
  }

  async function runRescan(source: 'camera' | 'gallery') {
    try {
      if (getCachedEntitlements()?.features.aiRuhsat === false) {
        Alert.alert(t('alerts.packageFeature'), t('alerts.aiLicenseUnavailable'))
        return
      }
      const perm =
        source === 'camera'
          ? await ImagePicker.requestCameraPermissionsAsync()
          : await ImagePicker.requestMediaLibraryPermissionsAsync()
      if (!perm.granted) {
        Alert.alert(
          t('alerts.permissionRequired'),
          source === 'camera'
            ? t('vehicleDetail.permissionCameraBody')
            : t('vehicleDetail.permissionGalleryBody'),
        )
        return
      }
      const result =
        source === 'camera'
          ? await ImagePicker.launchCameraAsync({
              mediaTypes: ['images'],
              quality: 0.45,
              base64: true,
              exif: false,
            })
          : await ImagePicker.launchImageLibraryAsync({
              mediaTypes: ['images'],
              quality: 0.45,
              base64: true,
              exif: false,
              allowsMultipleSelection: false,
            })
      if (result.canceled) return
      const asset = result.assets?.[0]
      if (!asset?.base64) {
        Alert.alert(t('alerts.errorTitle'), t('alerts.photoUnreadable'))
        return
      }
      setScanning(true)
      setRuhsatUri(asset.uri)
      const data = await scanRuhsat(asset.base64, asset.mimeType ?? 'image/jpeg')
      if (data.plate) setPlate(data.plate)
      if (data.brand) setBrand(data.brand)
      if (data.model) setModel(data.model)
      if (data.year) setYear(data.year)
      if (data.color) setColor(data.color)
      if (data.fuel) setFuel(mapFuel(data.fuel))
      if (data.chassis) setChassis(data.chassis)
      if (data.engineNo) setEngineNo(data.engineNo)
      if (data.engineVolume) setEngineVolume(data.engineVolume)
      if (!data.plate && !data.brand && !data.model) {
        Alert.alert(t('alerts.scanUnreadable'), t('vehicleDetail.scanLicensePartial'))
      }
    } catch (e) {
      Alert.alert(
        t('vehicleDetail.scanLicenseFailed'),
        e instanceof Error ? e.message : t('alerts.unknownErrorFields'),
      )
    } finally {
      setScanning(false)
    }
  }

  const rows = [
    { label: t('common.plate'), value: vehicle.plate },
    { label: t('vehicleDetail.brandModel'), value: `${vehicle.brand} ${vehicle.model}` },
    { label: t('vehicleDetail.modelYear'), value: vehicle.year },
    { label: t('common.color'), value: vehicle.color },
    { label: t('common.fuel'), value: fuelLabel(vehicle.fuel) },
    { label: t('common.arrivalDate'), value: vehicle.createdAt ? formatDateTime(vehicle.createdAt) : '' },
    { label: t('common.km'), value: vehicle.km ? `${vehicle.km} km` : '' },
    { label: t('common.chassis'), value: vehicle.chassis, mono: true },
    { label: t('common.engineNo'), value: vehicle.engineNo, mono: true },
    { label: t('common.engineVolume'), value: vehicle.engineVolume },
  ]

  return (
    <View className="flex flex-col gap-5">
      {editing ? (
        <View
          className="flex flex-col gap-3 rounded-2xl border-2 border-primary/30 bg-card p-4"
          style={cardShadow}
        >
          <View className="flex-row items-center justify-between">
            <View className="flex-row items-center gap-2">
              <Info size={16} color={colors.primary} />
              <Text className="text-sm font-bold text-muted-foreground">
                {t('vehicleDetail.editVehicle')}
              </Text>
            </View>
          </View>

          <Pressable
            onPress={() => setScanOpen(true)}
            disabled={scanning}
            className="h-12 flex-row items-center justify-center gap-2 rounded-xl bg-primary/10"
          >
            {scanning ? (
              <ActivityIndicator size="small" color={colors.primary} />
            ) : (
              <Sparkles size={16} color={colors.primary} />
            )}
            <Text className="text-sm font-bold text-primary">
              {scanning ? t('vehicleDetail.scanningLicense') : t('vehicleDetail.rescanLicense')}
            </Text>
          </Pressable>

          <TextField
            label={t('common.plate')}
            value={plate}
            onChange={(v) => setPlate(v.toUpperCase())}
            placeholder={t('newVehicle.plateEx')}
            required
          />
          <View className="flex-row gap-3">
            <TextField
              label={t('common.brand')}
              value={brand}
              onChange={setBrand}
              placeholder={t('newVehicle.brandEx')}
              className="flex-1"
              required
            />
            <TextField
              label={t('common.model')}
              value={model}
              onChange={setModel}
              placeholder={t('newVehicle.modelEx')}
              className="flex-1"
              required
            />
          </View>
          <View className="flex-row gap-3">
            <TextField
              label={t('common.year')}
              value={year}
              onChange={setYear}
              inputMode="numeric"
              placeholder={t('newVehicle.yearEx')}
              className="flex-1"
            />
            <TextField
              label={t('common.color')}
              value={color}
              onChange={setColor}
              placeholder={t('newVehicle.colorEx')}
              className="flex-1"
            />
          </View>
          <ArrivalDateField
            value={arrivalDate}
            onChange={setArrivalDate}
            hint={t('vehicleDetail.arrivalHintEdit')}
          />
          <View className="flex-row gap-3">
            <SelectField
              label={t('common.fuel')}
              value={fuel}
              onChange={setFuel}
              options={fuelOptions()}
              className="flex-1"
            />
            <TextField
              label={t('common.km')}
              value={km}
              onChange={setKm}
              inputMode="numeric"
              placeholder={t('newVehicle.kmEx')}
              className="flex-1"
            />
          </View>
          <TextField
            label={t('common.chassis')}
            value={chassis}
            onChange={(v) => setChassis(v.toUpperCase())}
            placeholder={t('newVehicle.chassisEx')}
          />
          <View className="flex-row gap-3">
            <TextField
              label={t('common.engineNo')}
              value={engineNo}
              onChange={setEngineNo}
              placeholder={t('newVehicle.engineEx')}
              className="flex-1"
            />
            <TextField
              label={t('common.engineVolume')}
              value={engineVolume}
              onChange={setEngineVolume}
              placeholder={t('newVehicle.volumeEx')}
              className="flex-1"
            />
          </View>

          {ruhsatUri ? (
            <View className="flex-row items-center gap-3">
              <Image source={{ uri: ruhsatUri }} resizeMode="cover" className="h-16 w-16 rounded-xl" />
              <Text className="flex-1 text-xs font-semibold text-muted-foreground">
                {t('vehicleDetail.newLicenseUpload')}
              </Text>
            </View>
          ) : null}

          <View className="mt-1 flex-row gap-2">
            <SaveButton onPress={() => void saveEdit()} disabled={saving || scanning} />
            <CancelButton onPress={cancelEdit} />
          </View>
        </View>
      ) : (
        <View className="rounded-2xl border border-border bg-card p-4" style={cardShadow}>
          <View className="flex-row items-center justify-between">
            <View className="flex-row items-center gap-2">
              <Info size={16} color={colors.primary} />
              <Text className="text-sm font-bold text-muted-foreground">
                {t('vehicleDetail.vehicleInfo')}
              </Text>
            </View>
            <Pressable
              onPress={startEdit}
              className="h-9 flex-row items-center justify-center gap-1.5 rounded-lg bg-secondary px-3"
            >
              <Pencil size={14} color={colors.secondaryForeground} />
              <Text className="text-xs font-bold text-secondary-foreground">{t('common.edit')}</Text>
            </Pressable>
          </View>
          <View className="mt-3">
            {rows.map((r, i) => (
              <View
                key={r.label}
                className={cn(
                  'flex-row items-center justify-between py-2.5',
                  i > 0 && 'border-t border-border',
                )}
              >
                <Text className="text-sm text-muted-foreground">{r.label}</Text>
                <Text
                  className={cn(
                    'ml-3 flex-1 text-right text-sm font-bold text-foreground',
                    r.mono && 'font-mono text-xs',
                  )}
                >
                  {r.value || '-'}
                </Text>
              </View>
            ))}
          </View>
        </View>
      )}

      <View className="rounded-2xl border border-border bg-card p-4" style={cardShadow}>
        <View className="flex-row items-center gap-2">
          <Phone size={16} color={colors.primary} />
          <Text className="text-sm font-bold text-muted-foreground">{t('common.customer')}</Text>
        </View>
        <Text className="mt-3 text-lg font-extrabold text-foreground">
          {vehicle.customer.name}
        </Text>
        <Pressable
          onPress={() =>
            Linking.openURL(`tel:${vehicle.customer.phone.replace(/\s/g, '')}`)
          }
          className="mt-2 flex-row items-center gap-2"
        >
          <Phone size={16} color={colors.primary} />
          <Text className="text-sm font-semibold text-primary">
            {vehicle.customer.phone}
          </Text>
        </Pressable>
        {vehicle.customer.address ? (
          <View className="mt-1.5 flex-row items-center gap-2">
            <MapPin size={16} color={colors.mutedForeground} />
            <Text className="text-sm text-muted-foreground">
              {vehicle.customer.address}
            </Text>
          </View>
        ) : null}
      </View>

      <View className="rounded-2xl border border-border bg-card p-4" style={cardShadow}>
        <Text className="text-sm font-bold text-muted-foreground">{t('vehicleDetail.licensePhoto')}</Text>
        <PhotoGallery
          workOrderId={vehicle.workOrderId}
          imageType="ruhsat"
          refreshKey={photosVersion}
          editable
        />
        <PhotoPicker
          uri={newRuhsatUri}
          onPick={(uri) => void addRuhsatPhoto(uri)}
          onClear={() => setNewRuhsatUri(null)}
        />
      </View>

      <AppSheet
        visible={scanOpen}
        onClose={() => setScanOpen(false)}
        title={t('vehicleDetail.rescanTitle')}
        subtitle={t('vehicleDetail.rescanSub')}
      >
        <SheetActionList
          onClose={() => setScanOpen(false)}
          actions={[
            {
              key: 'camera',
              label: t('common.camera'),
              description: t('vehicleDetail.rescanCameraDesc'),
              icon: Camera,
              tone: 'accent',
              onPress: () => void runRescan('camera'),
            },
            {
              key: 'gallery',
              label: t('common.gallery'),
              description: t('vehicleDetail.rescanGalleryDesc'),
              icon: ImagePlus,
              tone: 'primary',
              onPress: () => void runRescan('gallery'),
            },
          ]}
        />
        <SheetCancelButton onPress={() => setScanOpen(false)} />
      </AppSheet>
    </View>
  )
}

const COMPLAINT_CATEGORY_OPTIONS = COMPLAINT_CATEGORY_ORDER.map((value) => ({
  value,
  label: complaintCategoryLabel(value),
}))

function groupComplaintsByCategory(complaints: Complaint[]) {
  const map = new Map<ComplaintCategory, Complaint[]>()
  for (const c of complaints) {
    const key = c.category || 'diger'
    const list = map.get(key)
    if (list) list.push(c)
    else map.set(key, [c])
  }
  return COMPLAINT_CATEGORY_ORDER.filter((k) => map.has(k)).map((category) => ({
    category,
    label: complaintCategoryLabel(category),
    items: map.get(category)!,
  }))
}

function ComplaintTab({
  vehicle,
  onAdd,
  onUpdate,
  onDelete,
}: {
  vehicle: Vehicle
  onAdd: (text: string, category: ComplaintCategory) => Promise<string | undefined>
  onUpdate: (complaintId: string, text: string, category: ComplaintCategory) => void
  onDelete: (complaintId: string) => void
}) {
  const [open, setOpen] = useState(false)
  const [text, setText] = useState('')
  const [category, setCategory] = useState<ComplaintCategory>('diger')
  const [photoUri, setPhotoUri] = useState<string | null>(null)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editText, setEditText] = useState('')
  const [editCategory, setEditCategory] = useState<ComplaintCategory>('diger')
  const [editPhotoUri, setEditPhotoUri] = useState<string | null>(null)
  const [photosVersion, setPhotosVersion] = useState(0)
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null)

  async function save() {
    if (!text.trim()) {
      Alert.alert(t('alerts.missingInfoLong'), t('alerts.fillComplaint'))
      return
    }
    const newComplaintId = await onAdd(text.trim(), category)
    const uploaded = await attachPhotoAfterSave(vehicle.workOrderId, photoUri, 'hasar', {
      complaintId: newComplaintId,
    })
    if (uploaded && photoUri) setPhotosVersion((v) => v + 1)
    setText('')
    setCategory('diger')
    setPhotoUri(null)
    setOpen(false)
  }

  function startEdit(c: Complaint) {
    setEditingId(c.id)
    setEditText(c.text)
    setEditCategory(c.category || 'diger')
    setEditPhotoUri(null)
  }

  async function saveEdit() {
    if (!editText.trim()) {
      Alert.alert(t('alerts.missingInfoLong'), t('alerts.fillComplaint'))
      return
    }
    if (editingId) {
      onUpdate(editingId, editText.trim(), editCategory)
      const uploaded = await attachPhotoAfterSave(vehicle.workOrderId, editPhotoUri, 'hasar', {
        complaintId: editingId,
      })
      if (uploaded && editPhotoUri) setPhotosVersion((v) => v + 1)
    }
    setEditingId(null)
    setEditText('')
    setEditCategory('diger')
    setEditPhotoUri(null)
  }

  const groups = groupComplaintsByCategory(vehicle.complaints)

  return (
    <View className="flex flex-col gap-3">
      {vehicle.complaints.length === 0 && !open && (
        <EmptyState icon={MessageSquareWarning} text={t('vehicleDetail.noComplaints')} />
      )}

      {groups.map((g) => (
        <View key={g.category} className="gap-2">
          <View className="flex-row items-center justify-between px-0.5">
            <Text className="text-xs font-extrabold uppercase tracking-wide text-muted-foreground">
              {g.label}
            </Text>
            <Text className="text-xs font-semibold text-muted-foreground">
              {t('common.records', { n: g.items.length })}
            </Text>
          </View>
          {g.items.map((c) =>
            editingId === c.id ? (
              <View
                key={c.id}
                className="rounded-2xl border-2 border-primary/30 bg-card p-4"
                style={cardShadow}
              >
                <SelectField
                  label={t('common.category')}
                  value={editCategory}
                  onChange={(v) => setEditCategory(v as ComplaintCategory)}
                  options={COMPLAINT_CATEGORY_OPTIONS}
                />
                <View className="mt-3">
                  <TextArea
                    label={t('vehicleDetail.complaintRequest')}
                    value={editText}
                    onChange={setEditText}
                    rows={4}
                  />
                </View>
                <View className="mt-3">
                  <Text className="mb-2 text-xs font-bold uppercase tracking-wide text-muted-foreground">
                    {t('common.photos')}
                  </Text>
                  <PhotoGallery
                    workOrderId={vehicle.workOrderId}
                    imageType="hasar"
                    complaintId={c.id}
                    refreshKey={photosVersion}
                    editable
                  />
                  <View className="mt-2">
                    <PhotoPicker
                      uri={editPhotoUri}
                      onPick={setEditPhotoUri}
                      onClear={() => setEditPhotoUri(null)}
                    />
                  </View>
                </View>
                <View className="mt-3 flex-row gap-2">
                  <SaveButton onPress={() => void saveEdit()} />
                  <CancelButton
                    onPress={() => {
                      setEditingId(null)
                      setEditPhotoUri(null)
                    }}
                  />
                </View>
              </View>
            ) : confirmDeleteId === c.id ? (
              <View
                key={c.id}
                className="flex-row items-center gap-3 rounded-2xl border-2 border-destructive/40 bg-destructive/5 p-3"
              >
                <View className="flex-1 pl-1">
                  <Text className="text-sm font-bold text-foreground">{t('vehicleDetail.deleteProductTitle')}</Text>
                  <Text className="mt-0.5 text-xs text-muted-foreground" numberOfLines={2}>
                    {c.text}
                  </Text>
                </View>
                <Pressable
                  onPress={() => {
                    onDelete(c.id)
                    setConfirmDeleteId(null)
                  }}
                  className="h-11 flex-row items-center justify-center gap-1.5 rounded-xl bg-destructive px-4"
                >
                  <Trash2 size={16} color={colors.destructiveForeground} />
                  <Text className="text-sm font-bold text-destructive-foreground">{t('common.delete')}</Text>
                </Pressable>
                <Pressable
                  onPress={() => setConfirmDeleteId(null)}
                  className="h-11 w-11 items-center justify-center rounded-xl bg-secondary"
                >
                  <X size={20} color={colors.secondaryForeground} />
                </Pressable>
              </View>
            ) : (
              <View
                key={c.id}
                className="rounded-2xl border border-border bg-card p-4"
                style={cardShadow}
              >
                <View className="flex-row items-start gap-3">
                  <View className="mt-0.5 h-8 w-8 items-center justify-center rounded-lg bg-accent/15">
                    <MessageSquareWarning size={16} color={colors.accent} />
                  </View>
                  <View className="flex-1">
                    <Text className="text-[11px] font-bold uppercase tracking-wide text-accent">
                      {complaintCategoryLabel(c.category)}
                    </Text>
                    <Text className="mt-1 text-sm font-medium leading-relaxed text-foreground">
                      {c.text}
                    </Text>
                    <Text className="mt-1 text-xs text-muted-foreground">
                      {formatDateTime(c.createdAt)}
                    </Text>
                  </View>
                  <View className="flex-row items-center gap-1.5">
                    <Pressable
                      onPress={() => startEdit(c)}
                      className="h-9 w-9 items-center justify-center rounded-lg bg-secondary"
                    >
                      <Pencil size={14} color={colors.secondaryForeground} />
                    </Pressable>
                    <Pressable
                      onPress={() => setConfirmDeleteId(c.id)}
                      className="h-9 w-9 items-center justify-center rounded-lg bg-destructive/10"
                    >
                      <Trash2 size={14} color={colors.destructive} />
                    </Pressable>
                  </View>
                </View>
                <View className="mt-3">
                  <PhotoGallery
                    workOrderId={vehicle.workOrderId}
                    imageType="hasar"
                    complaintId={c.id}
                    refreshKey={photosVersion}
                  />
                </View>
              </View>
            ),
          )}
        </View>
      ))}

      <PhotoGallery
        workOrderId={vehicle.workOrderId}
        imageType="hasar"
        heading={t('vehicleDetail.otherPhotos')}
        refreshKey={photosVersion}
      />

      {open ? (
        <View className="rounded-2xl border border-border bg-card p-4" style={cardShadow}>
          <SelectField
            label={t('common.category')}
            value={category}
            onChange={(v) => setCategory(v as ComplaintCategory)}
            options={COMPLAINT_CATEGORY_OPTIONS}
          />
          <View className="mt-3">
            <TextArea
              label={t('vehicleDetail.newComplaint')}
              value={text}
              onChange={setText}
              rows={4}
              placeholder={t('vehicleDetail.complaintPlaceholder')}
            />
          </View>
          <PhotoPicker uri={photoUri} onPick={setPhotoUri} onClear={() => setPhotoUri(null)} />
          <View className="mt-3 flex-row gap-2">
            <SaveButton onPress={() => void save()} />
            <CancelButton
              onPress={() => {
                setOpen(false)
                setText('')
                setCategory('diger')
                setPhotoUri(null)
              }}
            />
          </View>
        </View>
      ) : (
        editingId === null && (
          <AddButton label={t('vehicleDetail.addComplaint')} onPress={() => setOpen(true)} />
        )
      )}
    </View>
  )
}

function ServiceTab({
  vehicle,
  catalog,
  categories = [],
  onAdd,
  onUpdate,
  onDelete,
}: {
  vehicle: Vehicle
  catalog: ServiceCatalogItem[]
  categories?: ServiceCategory[]
  onAdd: (s: Omit<ServiceItem, 'id'>, force?: boolean) => Promise<string | undefined>
  onUpdate: (id: string, s: Omit<ServiceItem, 'id'>) => void
  onDelete: (id: string) => void
}) {
  const [open, setOpen] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [confirmId, setConfirmId] = useState<string | null>(null)
  const [title, setTitle] = useState('')
  const [price, setPrice] = useState('')
  const [catalogId, setCatalogId] = useState<string | undefined>()
  const [photoUri, setPhotoUri] = useState<string | null>(null)
  const [photosVersion, setPhotosVersion] = useState(0)

  function reset() {
    setTitle('')
    setPrice('')
    setCatalogId(undefined)
    setPhotoUri(null)
    setOpen(false)
    setEditingId(null)
  }

  function startAdd() {
    setEditingId(null)
    setTitle('')
    setPrice('')
    setCatalogId(undefined)
    setPhotoUri(null)
    setOpen(true)
  }

  function startEdit(s: ServiceItem) {
    setOpen(false)
    setEditingId(s.id)
    setTitle(s.title)
    setPrice(String(s.price))
    setCatalogId(s.catalogId)
    setPhotoUri(null)
  }

  async function commit(priceNum: number, force = false) {
    const data = { title: title.trim(), price: priceNum, catalogId }
    try {
      const pendingPhoto = photoUri
      if (editingId) {
        onUpdate(editingId, data)
        const uploaded = await attachPhotoAfterSave(vehicle.workOrderId, pendingPhoto, 'diger', {
          serviceId: editingId,
        })
        if (uploaded && pendingPhoto) setPhotosVersion((v) => v + 1)
      } else {
        const newServiceId = await onAdd(data, force)
        const uploaded = await attachPhotoAfterSave(vehicle.workOrderId, pendingPhoto, 'diger', {
          serviceId: newServiceId,
        })
        if (uploaded && pendingPhoto) setPhotosVersion((v) => v + 1)
      }
      reset()
    } catch (e) {
      if (!force && e instanceof WorkOrderCompletedError) {
        Alert.alert(t('alerts.jobCompleted'), t('alerts.jobCompletedAddBody'), [
          { text: t('common.cancelAlt'), style: 'cancel' },
          { text: t('common.yesAdd'), onPress: () => commit(priceNum, true) },
        ])
      } else {
        showError(e)
      }
    }
  }

  function save() {
    if (!title.trim()) {
      Alert.alert(t('alerts.missingInfoLong'), t('alerts.fillServiceName'))
      return
    }
    const priceNum = Number(price) || 0
    if (priceNum === 0) {
      Alert.alert(t('alerts.priceNotEntered'), t('alerts.priceNotEnteredBody'), [
        { text: t('common.cancelAlt'), style: 'cancel' },
        { text: t('common.yesSave'), onPress: () => commit(priceNum) },
      ])
      return
    }
    commit(priceNum)
  }

  const fields = (
    <>
      <ServiceSuggestions
        catalog={catalog}
        categories={categories}
        onPick={(s) => {
          setTitle(s.name)
          setPrice(String(s.price))
          setCatalogId(s.id)
        }}
      />
      <TextField label={t('vehicleDetail.serviceDone')} value={title} onChange={setTitle} placeholder={t('vehicleDetail.servicePlaceholder')} />
      <TextField label={t('vehicleDetail.laborPriceLabel')} value={price} onChange={setPrice} inputMode="numeric" placeholder="0" />
      <PhotoPicker uri={photoUri} onPick={setPhotoUri} onClear={() => setPhotoUri(null)} />
    </>
  )

  return (
    <View className="flex flex-col gap-3">
      {vehicle.services.length === 0 && !open && (
        <EmptyState icon={Wrench} text={t('vehicleDetail.noServices')} />
      )}

      {vehicle.services.map((s) =>
        editingId === s.id ? (
          <ItemForm key={s.id} onSave={save} onCancel={reset} fields={fields} />
        ) : (
          <Row
            key={s.id}
            icon={Wrench}
            title={s.title}
            value={formatCurrency(s.price)}
            confirming={confirmId === s.id}
            onEdit={() => startEdit(s)}
            onDelete={() => setConfirmId(s.id)}
            onConfirmDelete={() => {
              onDelete(s.id)
              setConfirmId(null)
            }}
            onCancelDelete={() => setConfirmId(null)}
            footer={
              <PhotoGallery
                workOrderId={vehicle.workOrderId}
                imageType="diger"
                serviceId={s.id}
                refreshKey={photosVersion}
              />
            }
          />
        ),
      )}

      <PhotoGallery
        workOrderId={vehicle.workOrderId}
        imageType="diger"
        heading={t('vehicleDetail.servicePhotos')}
        showAllOfType
        refreshKey={photosVersion}
      />

      {open ? (
        <ItemForm onSave={save} onCancel={reset} fields={fields} />
      ) : (
        editingId === null && <AddButton label={t('vehicleDetail.addService')} onPress={startAdd} />
      )}
    </View>
  )
}

type PdfEditLine = InvoiceScanLine & {
  id: string
  selected: boolean
  salePrice: number
  match?: StockMatchState
}

function newPdfLineId() {
  return Math.random().toString(36).slice(2, 10)
}

function ProductTab({
  vehicle,
  onAdd,
  onUpdate,
  onDelete,
  onReturnToSupplier,
}: {
  vehicle: Vehicle
  onAdd: (p: Omit<ProductItem, 'id'>, force?: boolean) => Promise<void>
  onUpdate: (id: string, p: Omit<ProductItem, 'id'>) => void | Promise<void>
  onDelete: (id: string) => void
  onReturnToSupplier: (id: string) => void
}) {
  const [open, setOpen] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [confirmId, setConfirmId] = useState<string | null>(null)
  const [returnConfirmId, setReturnConfirmId] = useState<string | null>(null)
  const [name, setName] = useState('')
  const [productCode, setProductCode] = useState('')
  const [codeHits, setCodeHits] = useState<StockProductLite[]>([])
  const [qty, setQty] = useState('1')
  const [price, setPrice] = useState('')
  const [source, setSource] = useState<'stok' | 'disaridan'>('stok')
  const [stockProductId, setStockProductId] = useState<string | undefined>(undefined)
  const [supplierId, setSupplierId] = useState<string | undefined>(undefined)
  const [supplierName, setSupplierName] = useState('')
  const [purchasePrice, setPurchasePrice] = useState('')
  /** Satış (birim fiyat) elle değiştirildiyse alış ile senkron kesilir. */
  const [saleTouched, setSaleTouched] = useState(false)
  const [photoUri, setPhotoUri] = useState<string | null>(null)
  const [photosVersion, setPhotosVersion] = useState(0)
  const [pdfScanning, setPdfScanning] = useState(false)
  const [pdfSaving, setPdfSaving] = useState(false)
  const [pdfOpen, setPdfOpen] = useState(false)
  const [pdfLines, setPdfLines] = useState<PdfEditLine[]>([])
  const [pdfMatchSheetId, setPdfMatchSheetId] = useState<string | null>(null)
  const [paySupplier, setPaySupplier] = useState<{
    id: string
    name: string
    suggestAmount: number
  } | null>(null)
  const rematchTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  function reset() {
    setName('')
    setProductCode('')
    setCodeHits([])
    setQty('1')
    setPrice('')
    setSource('stok')
    setStockProductId(undefined)
    setSupplierId(undefined)
    setSupplierName('')
    setPurchasePrice('')
    setSaleTouched(false)
    setPhotoUri(null)
    setOpen(false)
    setEditingId(null)
  }

  function startAdd() {
    setEditingId(null)
    setName('')
    setProductCode('')
    setCodeHits([])
    setQty('1')
    setPrice('')
    setSource('stok')
    setStockProductId(undefined)
    setSupplierId(undefined)
    setSupplierName('')
    setPurchasePrice('')
    setSaleTouched(false)
    setPhotoUri(null)
    setOpen(true)
  }

  function startEdit(p: ProductItem) {
    setOpen(false)
    setEditingId(p.id)
    setName(p.name)
    setProductCode(p.manufacturerCode || p.supplierCode || '')
    setQty(String(p.quantity))
    setPrice(String(p.price))
    setSource(p.source ?? 'stok')
    setStockProductId(undefined)
    setSupplierId(p.supplierId)
    setSupplierName(p.supplierName ?? '')
    setPurchasePrice(p.purchasePrice != null ? String(p.purchasePrice) : String(p.price))
    setSaleTouched(
      p.purchasePrice != null && Number(p.purchasePrice) !== Number(p.price),
    )
  }

  /** Alış değişince satış henüz elle değiştirilmediyse aynı kalır (stok PDF akışı gibi). */
  function handlePurchaseChange(v: string) {
    setPurchasePrice(v)
    if (!saleTouched) setPrice(v)
  }

  function handlePriceChange(v: string) {
    setPrice(v)
    if (source === 'disaridan') setSaleTouched(true)
  }

  function handleNameChange(v: string) {
    setName(v)
    if (stockProductId) setStockProductId(undefined)
  }

  function handleProductCodeChange(v: string) {
    setProductCode(v)
    if (stockProductId) setStockProductId(undefined)
  }

  function applyCodeHit(s: StockProductLite) {
    setName(s.name)
    setProductCode(s.code?.trim() || productCode)
    setPrice(String(s.price))
    setPurchasePrice(String(s.purchasePrice ?? s.price))
    setSaleTouched(false)
    setStockProductId(s.id)
    setCodeHits([])
  }

  useEffect(() => {
    const q = productCode.trim()
    if (stockProductId || q.length < 2) {
      setCodeHits([])
      return
    }
    let active = true
    const t = setTimeout(() => {
      listStockProducts(q)
        .then((rows) => {
          if (!active) return
          const norm = (s?: string) => (s || '').replace(/[\s\-_.]/g, '').toLowerCase()
          const qn = norm(q)
          const exact = rows.filter((r) => norm(r.code) === qn)
          setCodeHits((exact.length ? exact : rows).slice(0, 5))
        })
        .catch(() => {
          if (active) setCodeHits([])
        })
    }, 280)
    return () => {
      active = false
      clearTimeout(t)
    }
  }, [productCode, stockProductId])

  useEffect(() => {
    if (source !== 'disaridan' || !supplierId || stockProductId || productCode.trim().length < 2) return
    let active = true
    const t = setTimeout(() => {
      matchStockLinesApi(supplierId, [
        { index: 0, name, rawCode: productCode.trim() },
      ])
        .then((results) => {
          if (!active) return
          const r = results[0]
          const extra = (r?.candidates ?? []).map((c) => ({
            id: c.stockId,
            name: c.name,
            price: c.price,
            quantity: c.quantity,
            code: c.code,
          }))
          if (extra.length === 0) return
          setCodeHits((prev) => {
            const seen = new Set(prev.map((p) => p.id))
            return [...prev, ...extra.filter((e) => !seen.has(e.id))].slice(0, 5)
          })
          if (r?.status === 'exact' && extra[0] && !name.trim()) setName(extra[0].name)
        })
        .catch(() => {
          /* katalog araması zaten gösteriliyor */
        })
    }, 400)
    return () => {
      active = false
      clearTimeout(t)
    }
  }, [productCode, supplierId, source, stockProductId, name])

  async function pickAndScanPdf() {
    if (!supplierId) {
      Alert.alert(t('common.supplier'), t('alerts.pickSupplier'))
      return
    }
    try {
      const picked = await DocumentPicker.getDocumentAsync({
        type: 'application/pdf',
        copyToCacheDirectory: true,
        multiple: false,
      })
      if (picked.canceled || !picked.assets?.[0]) return

      setPdfScanning(true)
      const asset = picked.assets[0]
      const base64 = await readUriAsBase64(asset.uri)
      const result = await scanInvoiceApi(base64, asset.mimeType ?? 'application/pdf')
      if (!result.lines.length) {
        Alert.alert(t('vehicleDetail.pdfAlertTitle'), t('vehicleDetail.pdfNoLines'))
        return
      }
      const mapped: PdfEditLine[] = result.lines.map((l) => {
        const codes = applyPdfLineCodes(l.name, l.code, l.brand)
        return {
          ...l,
          name: codes.name,
          code: codes.rawCode,
          brand: codes.brand ?? l.brand,
          id: newPdfLineId(),
          selected: true,
          salePrice: l.unitPrice,
          match: matchStateFromResult(undefined, codes.rawCode, codes.brand),
        }
      })
      try {
        const results = await matchStockLinesApi(
          supplierId,
          mapped.map((l, i) => ({ index: i, name: l.name, rawCode: l.code, brand: l.brand })),
        )
        const byIndex = new Map(results.map((r) => [r.index, r]))
        setPdfLines(
          mapped.map((l, i) => ({
            ...l,
            match: matchStateFromResult(byIndex.get(i), l.code, l.brand),
          })),
        )
      } catch {
        setPdfLines(
          mapped.map((l) => ({
            ...l,
            match: matchStateFromResult(undefined, l.code, l.brand),
          })),
        )
      }
      setPdfOpen(true)
    } catch (e) {
      showError(e)
    } finally {
      setPdfScanning(false)
    }
  }

  function updatePdfLine(id: string, patch: Partial<PdfEditLine>) {
    setPdfLines((prev) => prev.map((l) => (l.id === id ? { ...l, ...patch } : l)))
  }

  function decidePdfLine(id: string, decision: StockMatchDecision) {
    setPdfLines((prev) =>
      prev.map((l) => (l.id === id && l.match ? { ...l, match: { ...l.match, decision } } : l)),
    )
  }

  function setPdfManufacturerCode(id: string, code: string) {
    setPdfLines((prev) =>
      prev.map((l) =>
        l.id === id
          ? {
              ...l,
              match: l.match
                ? { ...l.match, manufacturerCode: code }
                : matchStateFromResult(undefined, code, l.brand),
            }
          : l,
      ),
    )
  }

  function schedulePdfRematch(id: string, rawCode: string, lineName: string, brand?: string) {
    if (!supplierId) return
    if (rematchTimer.current) clearTimeout(rematchTimer.current)
    rematchTimer.current = setTimeout(() => {
      void (async () => {
        try {
          const results = await matchStockLinesApi(supplierId, [
            { index: 0, name: lineName, rawCode: rawCode || undefined, brand },
          ])
          const r = results[0]
          setPdfLines((prev) =>
            prev.map((l) => {
              if (l.id !== id) return l
              const next = matchStateFromResult(r, rawCode, brand)
              return {
                ...l,
                match: {
                  ...next,
                  manufacturerCode: l.match?.manufacturerCode || next.manufacturerCode,
                  rawCode: l.match?.rawCode || next.rawCode,
                },
              }
            }),
          )
        } catch {
          /* eşleştirme hatası satırı bozmasın */
        }
      })()
    }, 400)
  }

  async function savePdfLines(force = false) {
    if (!supplierId) return
    const toSave = pdfLines.filter((l) => l.selected && l.name.trim().length >= 2)
    if (toSave.length === 0) {
      Alert.alert(t('supplierImport.noRows'), t('vehicleDetail.noLinesPick'))
      return
    }
    setPdfSaving(true)
    setPdfOpen(false)
    setPdfMatchSheetId(null)
    setOpen(false)
    // Web Modal overlay'inin kalkması için kayıt öncesi unmount'u işle.
    await new Promise((r) => setTimeout(r, Platform.OS === 'web' ? 50 : 0))
    try {
      for (const l of toSave) {
        const unit = Number(l.unitPrice) || 0
        const sale = l.salePrice > 0 ? Number(l.salePrice) : unit
        const d = l.match?.decision
        const consume = d?.kind === 'existing' && d.consumeStock
        const matchedName = d?.kind === 'existing' ? d.name : l.name.trim()
        await onAdd(
          {
            name: matchedName,
            quantity: Math.max(1, l.quantity),
            price: sale,
            source: consume ? 'stok' : 'disaridan',
            stockProductId: consume && d?.kind === 'existing' ? d.stockId : undefined,
            supplierId: consume ? undefined : supplierId,
            supplierName: consume ? undefined : supplierName || undefined,
            purchasePrice: unit,
            supplierCode: l.match?.rawCode || l.code,
            matchedStockProductId:
              !consume && d?.kind === 'existing' ? d.stockId : undefined,
            manufacturerCode: l.match?.manufacturerCode,
            brand: l.brand,
          },
          force,
        )
      }
      setPdfLines([])
      reset()
    } catch (e) {
      setPdfOpen(true)
      setOpen(true)
      if (!force && e instanceof WorkOrderCompletedError) {
        Alert.alert(t('alerts.jobCompleted'), t('vehicleDetail.completedAddProductConfirm'), [
          { text: t('common.cancelAlt'), style: 'cancel' },
          { text: t('common.yesAdd'), onPress: () => void savePdfLines(true) },
        ])
      } else {
        showError(e)
      }
    } finally {
      setPdfSaving(false)
    }
  }

  async function commit(priceNum: number, force = false) {
    const purchaseNum =
      source === 'disaridan'
        ? Number(purchasePrice) || priceNum
        : undefined
    const data: Omit<ProductItem, 'id'> = {
      name: name.trim(),
      quantity: Number(qty) || 1,
      price: priceNum,
      source,
      stockProductId: source === 'stok' ? stockProductId : undefined,
      supplierId: source === 'disaridan' ? supplierId : undefined,
      supplierName: source === 'disaridan' ? supplierName : undefined,
      purchasePrice: purchaseNum,
      supplierCode: productCode.trim() || undefined,
      manufacturerCode: productCode.trim() || undefined,
      matchedStockProductId:
        source === 'disaridan' && stockProductId ? stockProductId : undefined,
    }
    try {
      if (editingId) {
        await onUpdate(editingId, data)
      } else {
        const pendingPhoto = photoUri
        await onAdd(data, force)
        const uploaded = await attachPhotoAfterSave(vehicle.workOrderId, pendingPhoto, 'arac')
        if (uploaded && pendingPhoto) setPhotosVersion((v) => v + 1)
      }
      reset()
    } catch (e) {
      if (!force && e instanceof WorkOrderCompletedError) {
        Alert.alert(t('alerts.jobCompleted'), t('alerts.jobCompletedAddBody'), [
          { text: t('common.cancelAlt'), style: 'cancel' },
          { text: t('common.yesAdd'), onPress: () => commit(priceNum, true) },
        ])
      } else {
        showError(e)
      }
    }
  }

  function save() {
    if (!name.trim()) {
      Alert.alert(t('alerts.missingInfoLong'), t('vehicleDetail.fillProductName'))
      return
    }
    if (source === 'disaridan' && !supplierId) {
      Alert.alert(t('vehicleDetail.pickSupplierTitle'), t('vehicleDetail.pickSupplierForExternal'))
      return
    }
    const priceNum = Number(price) || 0
    if (priceNum === 0) {
      Alert.alert(t('alerts.priceNotEntered'), t('alerts.priceNotEnteredBody'), [
        { text: t('common.cancelAlt'), style: 'cancel' },
        { text: t('common.yesSave'), onPress: () => commit(priceNum) },
      ])
      return
    }
    commit(priceNum)
  }

  const canSave = name.trim().length > 0 && (source === 'stok' || !!supplierId)
  const pdfMatchLine = pdfMatchSheetId
    ? pdfLines.find((x) => x.id === pdfMatchSheetId)
    : undefined

  const formFields = (
    <>
      <View className="flex-row gap-1 rounded-2xl bg-secondary p-1">
        <Pressable
          onPress={() => {
            setSource('stok')
            setSupplierId(undefined)
            setSupplierName('')
            setSaleTouched(false)
          }}
          className={cn('flex-1 rounded-xl py-2.5', source === 'stok' && 'bg-card')}
          style={source === 'stok' ? cardShadow : undefined}
        >
          <Text
            className={cn(
              'text-center text-sm font-bold',
              source === 'stok' ? 'text-foreground' : 'text-muted-foreground',
            )}
          >
            {t('vehicleDetail.productSourceStock')}
          </Text>
        </Pressable>
        <Pressable
          onPress={() => {
            setSource('disaridan')
            setSaleTouched(false)
            if (purchasePrice === '' && price) setPurchasePrice(price)
            if (price === '' && purchasePrice) setPrice(purchasePrice)
          }}
          className={cn('flex-1 rounded-xl py-2.5', source === 'disaridan' && 'bg-card')}
          style={source === 'disaridan' ? cardShadow : undefined}
        >
          <Text
            className={cn(
              'text-center text-sm font-bold',
              source === 'disaridan' ? 'text-foreground' : 'text-muted-foreground',
            )}
          >
            {t('vehicleDetail.productSourceExternal')}
          </Text>
        </Pressable>
      </View>

      {source === 'disaridan' ? (
        <View className="rounded-xl border border-accent/30 bg-accent/10 px-3 py-2.5">
          <Text className="text-xs font-bold text-accent">{t('vehicleDetail.twoCashFlowsTitle')}</Text>
          <Text className="mt-1 text-[11px] leading-4 text-muted-foreground">
            {t('vehicleDetail.twoCashFlowsBody')}
          </Text>
        </View>
      ) : null}

      {source === 'stok' && (
        <StockCatalogPicker
          onPick={(s) => {
            setName(s.name)
            setProductCode(s.code?.trim() || '')
            setPrice(String(s.price))
            setPurchasePrice(String(s.purchasePrice ?? s.price))
            setSaleTouched(false)
            setStockProductId(s.id)
            setCodeHits([])
          }}
        />
      )}

      {source === 'disaridan' && (
        <>
          <SupplierPicker
            selectedId={supplierId}
            selectedName={supplierName}
            onSelect={(s) => {
              setSource('disaridan')
              setSupplierId(s.id)
              setSupplierName(s.name)
            }}
            onClear={() => {
              setSupplierId(undefined)
              setSupplierName('')
            }}
          />
          {getCachedEntitlements()?.features.aiInvoice ? (
            <>
              <Pressable
                onPress={() => void pickAndScanPdf()}
                disabled={pdfScanning || !supplierId}
                className={cn(
                  'h-12 flex-row items-center justify-center gap-2 rounded-xl border border-primary/30 bg-primary/10',
                  (!supplierId || pdfScanning) && 'opacity-50',
                )}
              >
                {pdfScanning ? (
                  <ActivityIndicator color={colors.primary} />
                ) : (
                  <>
                    <FileText size={18} color={colors.primary} />
                    <Text className="text-sm font-extrabold text-primary">{t('vehicleDetail.pdfAddFromPdf')}</Text>
                  </>
                )}
              </Pressable>
              {!supplierId ? (
                <Text className="text-xs text-muted-foreground">
                  {t('vehicleDetail.pdfNeedSupplier')}
                </Text>
              ) : null}
            </>
          ) : (
            <Text className="text-xs text-muted-foreground">
              {t('vehicleDetail.aiInvoiceOnlyEnterprise')}
            </Text>
          )}
        </>
      )}

      <TextField
        label={t('vehicleDetail.productCodeOptional')}
        value={productCode}
        onChange={handleProductCodeChange}
        placeholder={t('vehicleDetail.productCodePh')}
      />
      {codeHits.length > 0 ? (
        <View className="overflow-hidden rounded-xl border border-primary/25 bg-primary/5">
          <Text className="px-3 pt-2 text-[11px] font-bold text-primary">
            {t('vehicleDetail.codeNearMatch')}
          </Text>
          {codeHits.map((s, idx) => (
            <Pressable
              key={s.id}
              onPress={() => applyCodeHit(s)}
              className={cn(
                'flex-row items-center justify-between px-3 py-2.5',
                idx < codeHits.length - 1 && 'border-b border-border',
              )}
            >
              <View className="min-w-0 flex-1">
                <Text className="text-sm font-semibold text-foreground" numberOfLines={1}>
                  {s.name}
                </Text>
                {s.code ? (
                  <Text className="text-[11px] font-bold text-muted-foreground">{s.code}</Text>
                ) : null}
              </View>
              <Text className="text-xs font-bold text-muted-foreground">{formatCurrency(s.price)}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}
      <TextField
        label={t('vehicleDetail.productPartName')}
        value={name}
        onChange={handleNameChange}
        placeholder={t('vehicleDetail.productNamePh')}
        required
      />
      <View className="flex-row gap-3">
        <TextField
          label={t('vehicleDetail.qtyLabel')}
          value={qty}
          onChange={setQty}
          inputMode="numeric"
          placeholder="1"
          className="flex-1"
        />
        {source === 'disaridan' ? (
          <TextField
            label={t('vehicleDetail.purchaseSupplier')}
            value={purchasePrice}
            onChange={handlePurchaseChange}
            inputMode="numeric"
            placeholder="0"
            className="flex-1"
          />
        ) : (
          <TextField
            label={t('vehicleDetail.unitPrice')}
            value={price}
            onChange={handlePriceChange}
            inputMode="numeric"
            placeholder="0"
            className="flex-1"
          />
        )}
      </View>
      {source === 'disaridan' && (
        <>
          <TextField
            label={t('vehicleDetail.saleCustomer')}
            value={price}
            onChange={handlePriceChange}
            inputMode="numeric"
            placeholder={t('vehicleDetail.salePhSamePurchase')}
          />
          {!!purchasePrice && !!qty && (
            <Text className="text-[11px] text-muted-foreground">
              {t('vehicleDetail.extPriceHint', {
                debt: formatCurrency((Number(purchasePrice) || 0) * (Number(qty) || 1)),
                sale: formatCurrency((Number(price) || 0) * (Number(qty) || 1)),
              })}
            </Text>
          )}
        </>
      )}

      <PhotoPicker uri={photoUri} onPick={setPhotoUri} onClear={() => setPhotoUri(null)} />
    </>
  )

  return (
    <View className="flex flex-col gap-3">
      {vehicle.products.length === 0 && !open && (
        <EmptyState icon={Package} text={t('vehicleDetail.noProducts')} />
      )}

      {vehicle.products.map((p) =>
        editingId === p.id ? (
          <ItemForm key={p.id} onSave={save} onCancel={reset} fields={formFields} disabled={!canSave} />
        ) : (
          <ProductRow
            key={p.id}
            product={p}
            confirming={confirmId === p.id}
            returnConfirming={returnConfirmId === p.id}
            onEdit={() => startEdit(p)}
            onDelete={() => setConfirmId(p.id)}
            onConfirmDelete={() => {
              onDelete(p.id)
              setConfirmId(null)
            }}
            onCancelDelete={() => setConfirmId(null)}
            onRequestReturn={() => setReturnConfirmId(p.id)}
            onConfirmReturn={() => {
              onReturnToSupplier(p.id)
              setReturnConfirmId(null)
            }}
            onCancelReturn={() => setReturnConfirmId(null)}
            onPaySupplier={
              p.source === 'disaridan' && p.supplierId && !p.returnedAt
                ? () =>
                    setPaySupplier({
                      id: p.supplierId!,
                      name: p.supplierName ?? t('vehicleDetail.supplierDefault'),
                      suggestAmount: (p.purchasePrice ?? 0) * p.quantity,
                    })
                : undefined
            }
          />
        ),
      )}

      <PhotoGallery
        workOrderId={vehicle.workOrderId}
        imageType="arac"
        refreshKey={photosVersion}
      />

      {open ? (
        <ItemForm onSave={save} onCancel={reset} fields={formFields} disabled={!canSave} />
      ) : (
        editingId === null && <AddButton label={t('vehicleDetail.addProduct')} onPress={startAdd} />
      )}

      <AppSheet
        visible={pdfOpen}
        onClose={() => !pdfSaving && setPdfOpen(false)}
        title={t('vehicleDetail.pdfAddProduct')}
        subtitle={
          supplierName
            ? t('vehicleDetail.pdfSheetSubWithSupplier', { name: supplierName })
            : t('vehicleDetail.pdfSheetSubLinesOnly')
        }
        footer={
          <>
            <Pressable
              onPress={() => void savePdfLines()}
              disabled={pdfSaving}
              className="h-12 items-center justify-center rounded-xl bg-primary active:opacity-90"
            >
              {pdfSaving ? (
                <ActivityIndicator color={colors.primaryForeground} />
              ) : (
                <Text className="text-sm font-extrabold text-primary-foreground">
                  {t('vehicleDetail.pdfAddSelected')}
                </Text>
              )}
            </Pressable>
            <SheetCancelButton onPress={() => !pdfSaving && setPdfOpen(false)} />
          </>
        }
      >
        <View className="gap-3">
            {pdfLines.map((l, index) => (
              <View
                key={l.id}
                className="rounded-2xl border border-border bg-secondary/40 px-3 py-3"
              >
                <Pressable
                  onPress={() => updatePdfLine(l.id, { selected: !l.selected })}
                  className="mb-2 flex-row items-center gap-2"
                >
                  <View
                    className={cn(
                      'h-5 w-5 items-center justify-center rounded border',
                      l.selected ? 'border-primary bg-primary' : 'border-border bg-card',
                    )}
                  >
                    {l.selected && (
                      <Check size={12} color={colors.primaryForeground} strokeWidth={3} />
                    )}
                  </View>
                  <Text className="text-sm font-bold text-foreground">{t('vehicleDetail.rowLabel', { n: index + 1 })}</Text>
                </Pressable>
                <PdfCodeFields
                  rawCode={l.match?.rawCode || l.code || ''}
                  stockCode={l.match?.manufacturerCode || ''}
                  onRawCode={(v) => {
                    updatePdfLine(l.id, {
                      code: v,
                      match: l.match
                        ? {
                            ...l.match,
                            rawCode: v,
                            manufacturerCode: suggestStockCodeFromRaw(v, l.brand) || v,
                          }
                        : matchStateFromResult(undefined, v, l.brand),
                    })
                    schedulePdfRematch(l.id, v, l.name, l.brand)
                  }}
                  onStockCode={(v) => {
                    setPdfManufacturerCode(l.id, v)
                    schedulePdfRematch(l.id, v || l.code || '', l.name, l.brand)
                  }}
                />
                <TextField
                  label={t('vehicleDetail.productNameShort')}
                  value={l.name}
                  onChange={(v) => updatePdfLine(l.id, { name: v })}
                  placeholder={t('vehicleDetail.partNamePh')}
                />
                {l.match ? (
                  <MatchBadge
                    match={l.match}
                    mode="workorder"
                    onPress={() => setPdfMatchSheetId(l.id)}
                  />
                ) : null}
                {l.warning ? (
                  <Text className="mb-2 text-[11px] font-semibold text-amber-800">{l.warning}</Text>
                ) : null}
                <View className="mt-2 flex-row gap-2">
                  <TextField
                    label={t('vehicleDetail.qtyLabel')}
                    value={String(l.quantity)}
                    onChange={(v) =>
                      updatePdfLine(l.id, {
                        quantity: Math.max(1, parseInt(v.replace(/\D/g, ''), 10) || 1),
                      })
                    }
                    inputMode="numeric"
                    className="flex-1"
                  />
                  <TextField
                    label={t('supplierImport.purchase')}
                    value={l.unitPrice ? String(l.unitPrice) : ''}
                    onChange={(v) => {
                      const unitPrice = Number(v.replace(',', '.')) || 0
                      updatePdfLine(l.id, {
                        unitPrice,
                        salePrice:
                          l.salePrice === 0 || l.salePrice === l.unitPrice
                            ? unitPrice
                            : l.salePrice,
                      })
                    }}
                    inputMode="numeric"
                    className="flex-1"
                  />
                  <TextField
                    label={t('supplierImport.sale')}
                    value={l.salePrice ? String(l.salePrice) : ''}
                    onChange={(v) =>
                      updatePdfLine(l.id, { salePrice: Number(v.replace(',', '.')) || 0 })
                    }
                    inputMode="numeric"
                    className="flex-1"
                  />
                </View>
              </View>
            ))}
          </View>
      </AppSheet>

      {pdfMatchLine?.match ? (
        <StockMatchSheet
          visible
          onClose={() => setPdfMatchSheetId(null)}
          lineName={pdfMatchLine.name}
          match={pdfMatchLine.match}
          mode="workorder"
          onDecide={(d) => decidePdfLine(pdfMatchLine.id, d)}
          onManufacturerCodeChange={(c) => setPdfManufacturerCode(pdfMatchLine.id, c)}
        />
      ) : null}

      <SupplierPayFromJobSheet
        target={paySupplier}
        onClose={() => setPaySupplier(null)}
      />
    </View>
  )
}

function SupplierPayFromJobSheet({
  target,
  onClose,
}: {
  target: { id: string; name: string; suggestAmount: number } | null
  onClose: () => void
}) {
  const [amount, setAmount] = useState('')
  const [method, setMethod] = useState<'nakit' | 'kart' | 'havale'>('nakit')
  const [balance, setBalance] = useState<number | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!target) return
    setAmount(target.suggestAmount > 0 ? String(target.suggestAmount) : '')
    setMethod('nakit')
    setBusy(false)
    setBalance(null)
    getSupplierLedger(target.id)
      .then((l) => setBalance(l.supplier.balance))
      .catch(() => setBalance(null))
  }, [target])

  async function submit() {
    if (!target) return
    const value = Number(String(amount).replace(',', '.'))
    if (!Number.isFinite(value) || value <= 0) {
      Alert.alert(t('alerts.invalidAmount'), t('vehicleDetail.amountOverZero'))
      return
    }
    setBusy(true)
    try {
      const ledger = await recordSupplierPayment(
        target.id,
        value,
        `İş emri ödemesi · ${target.name}`,
        method,
      )
      setBalance(ledger.supplier.balance)
      Alert.alert(
        t('vehicleDetail.supplierPayOk'),
        t('vehicleDetail.supplierPayBalance', { balance: formatCurrency(ledger.supplier.balance) }),
      )
      onClose()
    } catch (e) {
      showError(e)
    } finally {
      setBusy(false)
    }
  }

  return (
    <AppSheet
      visible={!!target}
      onClose={onClose}
      title={t('vehicleDetail.supplierPaySheetTitle')}
      subtitle={
        target && balance != null
          ? t('vehicleDetail.supplierPaySheetSub', {
              name: target.name,
              balance: formatCurrency(balance),
            })
          : target?.name
      }
    >
      <View className="mb-3 rounded-xl border border-border bg-secondary/60 px-3 py-2.5">
        <Text className="text-xs text-muted-foreground">{t('vehicleDetail.supplierPayInfo')}</Text>
      </View>
      <TextField
        label={t('vehicleDetail.supplierPayAmountLabel')}
        value={amount}
        onChange={setAmount}
        inputMode="numeric"
        placeholder="0"
      />
      <Text className="mb-2 mt-3 text-xs font-bold uppercase tracking-wide text-muted-foreground">
        {t('common.method')}
      </Text>
      <View className="flex-row gap-2">
        {(
          [
            { key: 'nakit' as const, label: payMethodLabel('nakit') },
            { key: 'kart' as const, label: payMethodLabel('kart') },
            { key: 'havale' as const, label: payMethodLabel('havale') },
          ] as const
        ).map((m) => {
          const active = method === m.key
          return (
            <Pressable
              key={m.key}
              onPress={() => setMethod(m.key)}
              className={cn(
                'h-11 flex-1 items-center justify-center rounded-xl border-2',
                active ? 'border-primary bg-primary' : 'border-border bg-card',
              )}
            >
              <Text
                className={cn(
                  'text-sm font-bold',
                  active ? 'text-primary-foreground' : 'text-foreground',
                )}
              >
                {m.label}
              </Text>
            </Pressable>
          )
        })}
      </View>
      <Pressable
        onPress={() => void submit()}
        disabled={busy}
        className="mt-4 h-12 items-center justify-center rounded-xl bg-accent active:opacity-90"
      >
        {busy ? (
          <ActivityIndicator color={colors.accentForeground} />
        ) : (
          <Text className="text-sm font-extrabold text-accent-foreground">{t('vehicleDetail.saveSupplierPay')}</Text>
        )}
      </Pressable>
      <SheetCancelButton onPress={onClose} />
    </AppSheet>
  )
}

function StockCatalogPicker({ onPick }: { onPick: (s: StockProductLite) => void }) {
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<StockProductLite[]>([])
  const [loading, setLoading] = useState(false)
  const [pickedName, setPickedName] = useState<string | null>(null)

  useEffect(() => {
    let active = true
    setLoading(true)
    listStockProducts(query)
      .then((rows) => {
        if (active) setResults(rows)
      })
      .catch(() => {
        if (active) setResults([])
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [query])

  return (
    <View className="flex flex-col gap-1.5">
      <Text className="text-sm font-semibold text-muted-foreground">{t('vehicleDetail.stockProductSearch')}</Text>
      <View className="flex-row items-center gap-2 rounded-xl border border-border bg-card px-4">
        <Search size={18} color={colors.mutedForeground} />
        <TextInput
          value={query}
          onChangeText={(v) => {
            setQuery(v)
            setPickedName(null)
          }}
          placeholder={t('vehicleDetail.stockProductSearchPh')}
          placeholderTextColor={withAlpha(colors.mutedForeground, 0.6)}
          className="h-12 flex-1 text-sm font-medium text-foreground"
        />
      </View>
      {!loading && !pickedName && results.length > 0 && (
        <ScrollView
          style={{ maxHeight: 168 }}
          nestedScrollEnabled
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator
          className="rounded-xl border border-border bg-card"
          contentContainerStyle={{ gap: 0, paddingVertical: 2 }}
        >
          {results.slice(0, 30).map((s, idx) => (
            <Pressable
              key={s.id}
              onPress={() => {
                onPick(s)
                setPickedName(s.name)
              }}
              className={cn(
                'flex-row items-center justify-between px-3 py-2.5 active:bg-primary/5',
                idx < Math.min(results.length, 30) - 1 && 'border-b border-border',
              )}
            >
              <View className="min-w-0 flex-1 flex-row items-center gap-2">
                <Package size={14} color={colors.mutedForeground} />
                <View className="min-w-0 flex-1">
                  <Text className="text-sm font-semibold text-foreground" numberOfLines={1}>
                    {s.name}
                  </Text>
                  {s.code ? (
                    <Text className="text-[11px] font-bold text-muted-foreground" numberOfLines={1}>
                      {s.code}
                    </Text>
                  ) : null}
                </View>
              </View>
              <Text className="text-xs font-bold text-muted-foreground">
                {t('vehicleDetail.stockListQty', {
                  price: formatCurrency(s.price),
                  qty: s.quantity,
                })}
              </Text>
            </Pressable>
          ))}
        </ScrollView>
      )}
      {!loading && query.trim().length > 0 && results.length === 0 && !pickedName && (
        <Text className="px-1 text-xs text-muted-foreground">
          {t('vehicleDetail.stockCatalogMiss')}
        </Text>
      )}
      {pickedName && (
        <View className="flex-row items-center gap-1.5 self-start rounded-full bg-primary/10 px-3 py-1.5">
          <Check size={12} color={colors.primary} />
          <Text className="text-xs font-bold text-primary">{t('vehicleDetail.stockPicked', { name: pickedName })}</Text>
        </View>
      )}
    </View>
  )
}

function SupplierPicker({
  selectedId,
  selectedName,
  onSelect,
  onClear,
}: {
  selectedId?: string
  selectedName: string
  onSelect: (s: Supplier) => void
  onClear: () => void
}) {
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<Supplier[]>([])
  const [loading, setLoading] = useState(false)
  const [quickAdd, setQuickAdd] = useState(false)
  const [newName, setNewName] = useState('')
  const [newPhone, setNewPhone] = useState('')

  useEffect(() => {
    let active = true
    setLoading(true)
    listSuppliers(query)
      .then((rows) => {
        if (active) setResults(rows)
      })
      .catch(() => {
        if (active) setResults([])
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [query])

  async function handleQuickAdd() {
    if (!newName.trim()) return
    try {
      const created = await createSupplier({ name: newName.trim(), phone: newPhone.trim() || undefined })
      onSelect(created)
      setQuickAdd(false)
      setNewName('')
      setNewPhone('')
    } catch {
      /* hata mesajı üst seviyede zaten gösterilir */
    }
  }

  if (quickAdd) {
    return (
      <View className="rounded-xl border border-border bg-card p-3">
        <Text className="mb-2 text-xs font-bold text-muted-foreground">{t('vehicleDetail.newSupplierQuick')}</Text>
        <View className="flex flex-col gap-2">
          <TextField label={t('customers.supplierNameLabel')} value={newName} onChange={setNewName} placeholder={t('vehicleDetail.supplierNamePh')} />
          <TextField label={t('vehicleDetail.phoneOptional')} value={newPhone} onChange={setNewPhone} inputMode="tel" placeholder={t('vehicleDetail.phonePhTr')} />
          <View className="flex-row gap-2">
            <SaveButton onPress={handleQuickAdd} />
            <CancelButton onPress={() => setQuickAdd(false)} />
          </View>
        </View>
      </View>
    )
  }

  return (
    <View className="flex flex-col gap-1.5">
      <Text className="text-sm font-semibold text-muted-foreground">{t('vehicleDetail.supplierLedgerLabel')}</Text>
      {selectedId ? (
        <View className="flex-row items-center justify-between rounded-xl border-2 border-primary bg-primary/5 px-4 py-3">
          <View className="min-w-0 flex-1 flex-row items-center gap-2">
            <Truck size={16} color={colors.primary} />
            <Text className="text-sm font-bold text-foreground" numberOfLines={1}>
              {selectedName}
            </Text>
          </View>
          <Pressable onPress={onClear}>
            <X size={18} color={colors.mutedForeground} />
          </Pressable>
        </View>
      ) : (
        <>
          <View className="flex-row items-center gap-2 rounded-xl border border-border bg-card px-4">
            <Search size={18} color={colors.mutedForeground} />
            <TextInput
              value={query}
              onChangeText={setQuery}
              placeholder={t('vehicleDetail.supplierSearchPh')}
              placeholderTextColor={withAlpha(colors.mutedForeground, 0.6)}
              className="h-12 flex-1 text-sm font-medium text-foreground"
            />
          </View>
          {!loading && results.length > 0 && (
            <ScrollView
              style={{ maxHeight: 160 }}
              nestedScrollEnabled
              keyboardShouldPersistTaps="handled"
              className="rounded-xl border border-border bg-card"
            >
              {results.slice(0, 20).map((s, idx) => (
                <Pressable
                  key={s.id}
                  onPress={() => onSelect(s)}
                  className={cn(
                    'flex-row items-center justify-between px-3 py-2.5 active:bg-primary/5',
                    idx < Math.min(results.length, 20) - 1 && 'border-b border-border',
                  )}
                >
                  <View className="min-w-0 flex-1 flex-row items-center gap-2">
                    <Truck size={14} color={colors.mutedForeground} />
                    <Text className="flex-1 text-sm font-semibold text-foreground" numberOfLines={1}>
                      {s.name}
                    </Text>
                  </View>
                  <Text
                    className={cn(
                      'text-xs font-bold',
                      s.balance > 0 ? 'text-destructive' : 'text-muted-foreground',
                    )}
                  >
                    {s.balance > 0
                      ? t('vehicleDetail.debtAmount', { amount: formatCurrency(s.balance) })
                      : t('vehicleDetail.noDebtShort')}
                  </Text>
                </Pressable>
              ))}
            </ScrollView>
          )}
          <Pressable
            onPress={() => {
              setQuickAdd(true)
              setNewName(query)
            }}
            className="flex-row items-center gap-1.5 self-start rounded-lg px-1 py-1.5"
          >
            <Plus size={14} color={colors.primary} />
            <Text className="text-xs font-bold text-primary">{t('vehicleDetail.newSupplierQuick')}</Text>
          </Pressable>
        </>
      )}
    </View>
  )
}

function ProductRow({
  product,
  confirming,
  returnConfirming,
  onEdit,
  onDelete,
  onConfirmDelete,
  onCancelDelete,
  onRequestReturn,
  onConfirmReturn,
  onCancelReturn,
  onPaySupplier,
}: {
  product: ProductItem
  confirming: boolean
  returnConfirming: boolean
  onEdit: () => void
  onDelete: () => void
  onConfirmDelete: () => void
  onCancelDelete: () => void
  onRequestReturn: () => void
  onConfirmReturn: () => void
  onCancelReturn: () => void
  onPaySupplier?: () => void
}) {
  const isReturned = !!product.returnedAt
  const isExternal = product.source === 'disaridan'
  const purchaseUnit = product.purchasePrice ?? 0
  const purchaseTotal = purchaseUnit * product.quantity
  const saleTotal = product.price * product.quantity

  if (confirming) {
    return (
      <View className="flex-row items-center gap-3 rounded-2xl border-2 border-destructive/40 bg-destructive/5 p-3">
        <View className="flex-1 pl-1">
          <Text className="text-sm font-bold text-foreground">{t('vehicleDetail.deleteProductTitle')}</Text>
          <Text className="mt-0.5 text-xs text-muted-foreground" numberOfLines={2}>
            {product.name}
            {isExternal ? t('vehicleDetail.deleteProductExtHint') : ''}
          </Text>
        </View>
        <Pressable
          onPress={onConfirmDelete}
          className="h-11 flex-row items-center justify-center gap-1.5 rounded-xl bg-destructive px-4"
        >
          <Trash2 size={16} color={colors.destructiveForeground} />
          <Text className="text-sm font-bold text-destructive-foreground">{t('common.delete')}</Text>
        </Pressable>
        <Pressable
          onPress={onCancelDelete}
          className="h-11 w-11 items-center justify-center rounded-xl bg-secondary"
        >
          <X size={20} color={colors.secondaryForeground} />
        </Pressable>
      </View>
    )
  }

  if (returnConfirming) {
    return (
      <View className="rounded-2xl border-2 border-accent/40 bg-accent/5 p-3">
        <Text className="text-sm font-bold text-foreground">{t('vehicleDetail.returnToSupplierTitle')}</Text>
        <Text className="mt-1 text-xs leading-4 text-muted-foreground">
          {t('vehicleDetail.returnToSupplierBody', {
            name: product.name,
            sale: formatCurrency(saleTotal),
            purchase: formatCurrency(purchaseTotal),
          })}
        </Text>
        <View className="mt-3 flex-row gap-2">
          <Pressable
            onPress={onConfirmReturn}
            className="h-11 flex-1 flex-row items-center justify-center gap-1.5 rounded-xl bg-accent"
          >
            <Undo2 size={16} color={colors.accentForeground} />
            <Text className="text-sm font-bold text-accent-foreground">{t('vehicleDetail.returnShort')}</Text>
          </Pressable>
          <Pressable
            onPress={onCancelReturn}
            className="h-11 w-11 items-center justify-center rounded-xl bg-secondary"
          >
            <X size={20} color={colors.secondaryForeground} />
          </Pressable>
        </View>
      </View>
    )
  }

  return (
    <View
      className={cn(
        'rounded-2xl border border-border bg-card p-4',
        isReturned && 'opacity-70',
      )}
      style={cardShadow}
    >
      <View className="flex-row items-start gap-3">
        <View className="h-10 w-10 items-center justify-center rounded-xl bg-primary/10">
          <Package size={20} color={colors.primary} />
        </View>
        <View className="min-w-0 flex-1">
          <Text className="text-sm font-bold text-foreground">{product.name}</Text>
          {product.manufacturerCode || product.supplierCode ? (
            <Text className="mt-0.5 text-[11px] font-bold text-muted-foreground">
              {t('vehicleDetail.codeLine', {
                code: product.manufacturerCode || product.supplierCode,
              })}
            </Text>
          ) : null}
          <Text className="mt-0.5 text-xs text-muted-foreground">
            {t('vehicleDetail.qtyCount', { n: product.quantity })}
            {isExternal ? t('vehicleDetail.badgeExternalSource') : t('vehicleDetail.badgeStockSource')}
          </Text>
          {isExternal ? (
            <View className="mt-1.5 gap-0.5">
              <Text className="text-xs font-bold text-destructive">
                {t('vehicleDetail.purchaseRow', {
                  unit: formatCurrency(purchaseUnit),
                  qty: product.quantity,
                  total: formatCurrency(purchaseTotal),
                })}
              </Text>
              <Text className="text-xs font-bold text-foreground">
                {t('vehicleDetail.saleRow', {
                  unit: formatCurrency(product.price),
                  qty: product.quantity,
                  total: formatCurrency(saleTotal),
                })}
              </Text>
            </View>
          ) : (
            <Text className="mt-0.5 text-sm font-extrabold text-foreground">
              {formatCurrency(saleTotal)}
            </Text>
          )}
        </View>
        {!isReturned ? (
          <View className="flex-row items-center gap-1.5">
            <Pressable
              onPress={onEdit}
              className="h-10 w-10 items-center justify-center rounded-xl bg-secondary"
            >
              <Pencil size={16} color={colors.secondaryForeground} />
            </Pressable>
            <Pressable
              onPress={onDelete}
              className="h-10 w-10 items-center justify-center rounded-xl bg-destructive/10"
            >
              <Trash2 size={16} color={colors.destructive} />
            </Pressable>
          </View>
        ) : null}
      </View>

      {isExternal && (
        <View className="mt-3 gap-2 border-t border-border pt-3">
          <View className="flex-row flex-wrap items-center gap-2">
            <View className="flex-row items-center gap-1.5 rounded-full bg-accent/10 px-2.5 py-1">
              <Truck size={12} color={colors.accent} />
              <Text className="text-xs font-bold text-accent">
                {product.supplierName ?? t('vehicleDetail.supplierDefault')}
              </Text>
            </View>
            {isReturned ? (
              <View className="rounded-full bg-secondary px-2.5 py-1">
                <Text className="text-xs font-bold text-muted-foreground">{t('vehicleDetail.returnedBadge')}</Text>
              </View>
            ) : (
              <View className="rounded-full bg-destructive/10 px-2.5 py-1">
                <Text className="text-xs font-bold text-destructive">
                  {t('vehicleDetail.ledgerDebtBadge', { amount: formatCurrency(purchaseTotal) })}
                </Text>
              </View>
            )}
          </View>
          {!isReturned ? (
            <View className="flex-row gap-2">
              {onPaySupplier ? (
                <Pressable
                  onPress={onPaySupplier}
                  className="h-10 flex-1 flex-row items-center justify-center gap-1.5 rounded-xl border-2 border-accent bg-accent/10 active:opacity-90"
                >
                  <Banknote size={14} color={colors.accent} />
                  <Text className="text-xs font-extrabold text-accent">{t('vehicleDetail.paySupplierShort')}</Text>
                </Pressable>
              ) : null}
              <Pressable
                onPress={onRequestReturn}
                className="h-10 flex-1 flex-row items-center justify-center gap-1.5 rounded-xl border-2 border-border bg-card active:opacity-90"
              >
                <Undo2 size={14} color={colors.foreground} />
                <Text className="text-xs font-extrabold text-foreground">{t('vehicleDetail.returnShort')}</Text>
              </Pressable>
            </View>
          ) : null}
        </View>
      )}
    </View>
  )
}

function ServiceSuggestions({
  catalog,
  categories = [],
  onPick,
}: {
  catalog: ServiceCatalogItem[]
  categories?: ServiceCategory[]
  onPick: (item: ServiceCatalogItem) => void
}) {
  const cats = useMemo(() => {
    const fromShop = categories.map((c) => c.code)
    const fallback = Object.keys(SERVICE_CATEGORY_LABELS)
    const all = (fromShop.length > 0 ? fromShop : fallback).filter((c) =>
      catalog.some((s) => s.category === c),
    )
    const extra = [...new Set(catalog.map((s) => s.category))].filter((c) => !all.includes(c))
    return [...all, ...extra]
  }, [catalog, categories])
  const [cat, setCat] = useState(cats[0] ?? 'periyodik')
  const activeCat = cats.includes(cat) ? cat : (cats[0] ?? 'periyodik')
  const items = catalog.filter((s) => s.category === activeCat)
  function labelOf(code: string) {
    return categories.find((c) => c.code === code)?.label ?? SERVICE_CATEGORY_LABELS[code] ?? code
  }

  if (catalog.length === 0) {
    return (
      <Text className="text-xs text-muted-foreground">
        {t('vehicleDetail.noPresetServices')}
      </Text>
    )
  }

  return (
    <View className="gap-2">
      <Text className="text-xs font-bold text-muted-foreground">
        {t('vehicleDetail.presetServices')}
      </Text>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ gap: 6, paddingRight: 4 }}
      >
        {cats.map((c) => {
          const active = c === activeCat
          return (
            <Pressable
              key={c}
              onPress={() => setCat(c)}
              className={cn(
                'rounded-full px-3 py-1.5',
                active ? 'bg-primary' : 'bg-secondary',
              )}
            >
              <Text
                className={cn(
                  'text-xs font-bold',
                  active ? 'text-primary-foreground' : 'text-secondary-foreground',
                )}
              >
                {labelOf(c)}
              </Text>
            </Pressable>
          )
        })}
      </ScrollView>
      <View className="flex-row flex-wrap gap-2">
        {items.map((s, i) => (
          <Pressable
            key={s.id ?? `${s.name}-${i}`}
            onPress={() => onPick(s)}
            className="rounded-lg border border-border bg-secondary px-2.5 py-1.5 active:bg-primary/10"
          >
            <Text className="text-xs font-semibold text-foreground">{s.name}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  )
}

function PhotoPicker({
  uri,
  onPick,
  onClear,
}: {
  uri: string | null
  onPick: (uri: string) => void
  onClear: () => void
}) {
  const [pickerOpen, setPickerOpen] = useState(false)

  async function pickFrom(source: 'camera' | 'gallery') {
    const perm =
      source === 'camera'
        ? await ImagePicker.requestCameraPermissionsAsync()
        : await ImagePicker.requestMediaLibraryPermissionsAsync()
    if (!perm.granted) {
      Alert.alert(t('alerts.permissionRequired'), t('alerts.photoAddPermBody'))
      return
    }
    const result =
      source === 'camera'
        ? await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 0.6 })
        : await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.6 })
    if (result.canceled) return
    const asset = result.assets?.[0]
    if (asset?.uri) onPick(asset.uri)
  }

  return (
    <View className="mt-3">
      <AppSheet
        visible={pickerOpen}
        onClose={() => setPickerOpen(false)}
        title={t('vehicleDetail.addPhotoTitle')}
        subtitle={t('vehicleDetail.addPhotoSub')}
      >
        <SheetActionList
          onClose={() => setPickerOpen(false)}
          actions={[
            {
              key: 'camera',
              label: t('common.camera'),
              description: t('vehicleDetail.takeNewPhoto'),
              icon: Camera,
              tone: 'accent',
              onPress: () => pickFrom('camera'),
            },
            {
              key: 'gallery',
              label: t('common.gallery'),
              description: t('vehicleDetail.pickFromGallery'),
              icon: ImagePlus,
              tone: 'primary',
              onPress: () => pickFrom('gallery'),
            },
          ]}
        />
        <SheetCancelButton onPress={() => setPickerOpen(false)} />
      </AppSheet>

      {uri ? (
        <View className="flex-row items-center gap-3">
          <Image source={{ uri }} resizeMode="cover" className="h-16 w-16 rounded-xl" />
          <Pressable
            onPress={onClear}
            className="h-9 flex-row items-center gap-1.5 rounded-lg bg-secondary px-3"
          >
            <X size={14} color={colors.secondaryForeground} />
            <Text className="text-xs font-bold text-secondary-foreground">{t('common.remove')}</Text>
          </Pressable>
        </View>
      ) : (
        <Pressable
          onPress={() => setPickerOpen(true)}
          className="h-12 flex-row items-center justify-center gap-2 rounded-xl border border-dashed border-border bg-secondary/50"
        >
          <ImagePlus size={16} color={colors.mutedForeground} />
          <Text className="text-sm font-semibold text-muted-foreground">{t('vehicleDetail.addPhotoTitle')}</Text>
        </Pressable>
      )}
    </View>
  )
}

function imageLinkId(
  row: WorkOrderImage & { ComplaintId?: string; ServiceId?: string },
  key: 'complaint' | 'service',
) {
  const v = key === 'complaint' ? (row.complaintId ?? row.ComplaintId) : (row.serviceId ?? row.ServiceId)
  return (v ?? '').toString().toLowerCase()
}

function sameLinkId(a?: string, b?: string) {
  return !!a && !!b && a.toLowerCase() === b.toLowerCase()
}

function PhotoGallery({
  workOrderId,
  imageType,
  complaintId,
  serviceId,
  heading,
  refreshKey = 0,
  editable = false,
  showAllOfType = false,
}: {
  workOrderId: string
  imageType: string
  /** Verilirse sadece bu şikayete ait fotoğraflar gösterilir. */
  complaintId?: string
  /** Verilirse sadece bu işleme ait fotoğraflar gösterilir. */
  serviceId?: string
  /** Başlık metni özelleştirmesi (örn. "Diğer Fotoğraflar"). Verilmezse "Fotoğraflar (N)" kullanılır. */
  heading?: string
  /** Yükleme sonrası galeriyi yeniden çekmek için artırılır. */
  refreshKey?: number
  /** true ise her fotoğrafın üzerinde silme (X) rozeti gösterilir. */
  editable?: boolean
  /** true ise bu tipteki tüm fotoğraflar (şikayete bağlı olanlar hariç) gösterilir. */
  showAllOfType?: boolean
}) {
  const [images, setImages] = useState<WorkOrderImage[]>([])
  const [loaded, setLoaded] = useState(false)
  const [previewUri, setPreviewUri] = useState<string | null>(null)
  const [expanded, setExpanded] = useState(true)
  const [deletingId, setDeletingId] = useState<string | null>(null)

  function confirmDeleteImage(img: WorkOrderImage) {
    Alert.alert(t('alerts.deletePhotoTitle'), t('alerts.deletePhotoBody'), [
      { text: t('common.cancelAlt'), style: 'cancel' },
      {
        text: t('common.delete'),
        style: 'destructive',
        onPress: async () => {
          setDeletingId(img.id)
          try {
            await deleteWorkOrderImage(workOrderId, img.id)
            setImages((prev) => prev.filter((i) => i.id !== img.id))
          } catch (e) {
            showError(e)
          } finally {
            setDeletingId(null)
          }
        },
      },
    ])
  }

  useEffect(() => {
    let active = true
    setLoaded(false)
    getWorkOrderImages(workOrderId)
      .then((rows) => {
        if (!active) return
        const byType = rows.filter((r) => r.imageType === imageType)
        const filtered = complaintId
          ? byType.filter((r) => sameLinkId(imageLinkId(r, 'complaint'), complaintId))
          : serviceId
            ? byType.filter((r) => sameLinkId(imageLinkId(r, 'service'), serviceId))
            : showAllOfType
              ? byType.filter((r) => !imageLinkId(r, 'complaint'))
              : byType.filter((r) => !imageLinkId(r, 'complaint') && !imageLinkId(r, 'service'))
        setImages(filtered)
      })
      .catch(() => {
        /* fotoğraflar yüklenemedi — sekmeyi kullanılamaz hale getirmeyelim */
      })
      .finally(() => {
        if (active) setLoaded(true)
      })
    return () => {
      active = false
    }
  }, [workOrderId, imageType, complaintId, serviceId, refreshKey, showAllOfType])

  if (!loaded || images.length === 0) return null

  return (
    <>
      <Pressable
        onPress={() => setExpanded((v) => !v)}
        className="flex-row items-center justify-between rounded-xl bg-secondary/60 px-3 py-2"
      >
        <View className="flex-row items-center gap-2">
          <ImagePlus size={16} color={colors.mutedForeground} />
          <Text className="text-xs font-bold text-muted-foreground">
            {heading ?? t('vehicleDetail.photosHeading', { n: images.length })}
          </Text>
        </View>
        {expanded ? (
          <ChevronUp size={18} color={colors.mutedForeground} />
        ) : (
          <ChevronDown size={18} color={colors.mutedForeground} />
        )}
      </Pressable>

      {expanded && (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ gap: 8, marginTop: 8 }}
        >
          {images.map((img) => {
            const uri = absoluteImageUrl(img.url)
            return (
              <View key={img.id} className="relative">
                <Pressable onPress={() => setPreviewUri(uri)} disabled={deletingId === img.id}>
                  <Image
                    source={{ uri }}
                    resizeMode="cover"
                    className="h-16 w-16 rounded-xl bg-secondary"
                    style={deletingId === img.id ? { opacity: 0.4 } : undefined}
                  />
                </Pressable>
                {editable ? (
                  <Pressable
                    onPress={() => confirmDeleteImage(img)}
                    disabled={deletingId === img.id}
                    className="absolute -right-1.5 -top-1.5 h-6 w-6 items-center justify-center rounded-full bg-destructive"
                    style={{ elevation: 2 }}
                  >
                    <X size={13} color={colors.destructiveForeground} />
                  </Pressable>
                ) : null}
              </View>
            )
          })}
        </ScrollView>
      )}

      <Modal
        visible={!!previewUri}
        transparent
        animationType="fade"
        onRequestClose={() => setPreviewUri(null)}
      >
        <Pressable
          onPress={() => setPreviewUri(null)}
          className="flex-1 items-center justify-center bg-foreground/90"
        >
          {previewUri ? (
            <Image
              source={{ uri: previewUri }}
              resizeMode="contain"
              className="h-full w-full"
            />
          ) : null}
          <Pressable
            onPress={() => setPreviewUri(null)}
            className="absolute right-5 top-14 h-11 w-11 items-center justify-center rounded-xl bg-card"
          >
            <X size={22} color={colors.foreground} />
          </Pressable>
        </Pressable>
      </Modal>
    </>
  )
}

function Row({
  icon: Icon,
  title,
  subtitle,
  value,
  confirming,
  onEdit,
  onDelete,
  onConfirmDelete,
  onCancelDelete,
  footer,
}: {
  icon: IconType
  title: string
  subtitle?: string
  value: string
  confirming: boolean
  onEdit: () => void
  onDelete: () => void
  onConfirmDelete: () => void
  onCancelDelete: () => void
  footer?: React.ReactNode
}) {
  if (confirming) {
    return (
      <View className="flex-row items-center gap-3 rounded-2xl border-2 border-destructive/40 bg-destructive/5 p-3">
        <View className="flex-1 pl-1">
          <Text className="text-sm font-bold text-foreground">{t('vehicleDetail.deleteProductTitle')}</Text>
          <Text className="mt-0.5 text-xs text-muted-foreground" numberOfLines={1}>
            {title}
          </Text>
        </View>
        <Pressable
          onPress={onConfirmDelete}
          className="h-11 flex-row items-center justify-center gap-1.5 rounded-xl bg-destructive px-4"
        >
          <Trash2 size={16} color={colors.destructiveForeground} />
          <Text className="text-sm font-bold text-destructive-foreground">{t('common.delete')}</Text>
        </Pressable>
        <Pressable
          onPress={onCancelDelete}
          className="h-11 w-11 items-center justify-center rounded-xl bg-secondary"
        >
          <X size={20} color={colors.secondaryForeground} />
        </Pressable>
      </View>
    )
  }

  return (
    <View className="rounded-2xl border border-border bg-card p-4" style={cardShadow}>
      <View className="flex-row items-center gap-3">
        <View className="h-10 w-10 items-center justify-center rounded-xl bg-primary/10">
          <Icon size={20} color={colors.primary} />
        </View>
        <View className="min-w-0 flex-1">
          <Text className="text-sm font-bold text-foreground">{title}</Text>
          {subtitle ? (
            <Text className="mt-0.5 text-xs text-muted-foreground">{subtitle}</Text>
          ) : null}
          <Text className="mt-0.5 text-sm font-extrabold text-foreground">{value}</Text>
        </View>
        <View className="flex-row items-center gap-1.5">
          <Pressable
            onPress={onEdit}
            className="h-10 w-10 items-center justify-center rounded-xl bg-secondary"
          >
            <Pencil size={16} color={colors.secondaryForeground} />
          </Pressable>
          <Pressable
            onPress={onDelete}
            className="h-10 w-10 items-center justify-center rounded-xl bg-destructive/10"
          >
            <Trash2 size={16} color={colors.destructive} />
          </Pressable>
        </View>
      </View>
      {footer ? <View className="mt-3">{footer}</View> : null}
    </View>
  )
}

function ItemForm({
  fields,
  onSave,
  onCancel,
  disabled,
}: {
  fields: React.ReactNode
  onSave: () => void
  onCancel: () => void
  disabled?: boolean
}) {
  return (
    <View
      className="flex flex-col gap-3 rounded-2xl border-2 border-primary/30 bg-card p-4"
      style={cardShadow}
    >
      {fields}
      <View className="flex-row gap-2">
        <SaveButton onPress={onSave} disabled={disabled} />
        <CancelButton onPress={onCancel} />
      </View>
    </View>
  )
}

function EmptyState({ icon: Icon, text }: { icon: IconType; text: string }) {
  return (
    <View className="items-center py-10">
      <View className="h-14 w-14 items-center justify-center rounded-2xl bg-secondary">
        <Icon size={28} color={colors.mutedForeground} />
      </View>
      <Text className="mt-3 text-sm font-medium text-muted-foreground">{text}</Text>
    </View>
  )
}

function AddButton({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      className="h-14 w-full flex-row items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-primary/30 bg-primary/5 active:bg-primary/10"
    >
      <Plus size={20} color={colors.primary} />
      <Text className="text-base font-bold text-primary">{label}</Text>
    </Pressable>
  )
}

function SaveButton({ onPress, disabled }: { onPress: () => void; disabled?: boolean }) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      className={cn(
        'h-12 flex-1 flex-row items-center justify-center gap-2 rounded-xl bg-accent',
        disabled && 'opacity-40',
      )}
    >
      <Check size={16} color={colors.accentForeground} />
      <Text className="text-sm font-extrabold text-accent-foreground">{t('common.save')}</Text>
    </Pressable>
  )
}

function CancelButton({ onPress }: { onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      className="h-12 items-center justify-center rounded-xl bg-secondary px-5"
    >
      <Text className="text-sm font-bold text-secondary-foreground">{t('common.cancel')}</Text>
    </Pressable>
  )
}

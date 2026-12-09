import { useEffect, useMemo, useRef, useState } from 'react'
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  Text,
  View,
} from 'react-native'
import * as DocumentPicker from 'expo-document-picker'
import { readUriAsBase64 } from '@/lib/read-base64'
import { AlertTriangle, ArrowLeft, Check, FileText, Keyboard, Plus, Trash2, Truck } from 'lucide-react-native'
import { cn } from '@/lib/utils'
import {
  STOCK_CATEGORY_LABELS,
  type StockCategory,
  type Supplier,
} from '@/lib/types'
import { TextField, SelectField } from '@/components/form-field'
import { KeyboardAwareScrollView } from '@/components/keyboard-aware-scroll'
import { formatCurrency } from '@/lib/format'
import { colors } from '@/lib/theme'
import { cardShadow } from '@/components/vehicle-card'
import { t } from '@/i18n'
import { MatchBadge, PdfCodeFields, StockMatchSheet } from '@/components/stock-match-sheet'
import {
  applyPdfLineCodes,
  isDecided,
  matchStateFromResult,
  suggestStockCodeFromRaw,
  type StockMatchDecision,
  type StockMatchState,
} from '@/lib/stock-match'
import {
  importPurchaseApi,
  listSuppliers,
  matchStockLinesApi,
  scanInvoiceApi,
  type InvoiceScanLine,
} from '@/lib/api'

type Step = 'supplier' | 'pdf' | 'review'
type EditLine = InvoiceScanLine & {
  id: string
  selected: boolean
  salePrice: number
  category: StockCategory
  /** PDF'den geldiyse stok eşleştirme durumu; manuel satırda yok */
  match?: StockMatchState
}

const categoryOptions = (Object.keys(STOCK_CATEGORY_LABELS) as StockCategory[]).map((key) => ({
  value: key,
  label: STOCK_CATEGORY_LABELS[key],
}))

function uid() {
  return Math.random().toString(36).slice(2, 10)
}

function emptyLine(): EditLine {
  return {
    id: uid(),
    name: '',
    quantity: 1,
    unitPrice: 0,
    lineTotal: 0,
    selected: true,
    salePrice: 0,
    category: 'diger',
  }
}

export function SupplierImport({
  onCancel,
  onDone,
}: {
  onCancel: () => void
  onDone: () => Promise<void> | void
}) {
  const [step, setStep] = useState<Step>('supplier')
  const [suppliers, setSuppliers] = useState<Supplier[]>([])
  const [loadingSuppliers, setLoadingSuppliers] = useState(true)
  const [supplierId, setSupplierId] = useState<string | null>(null)
  const [scanning, setScanning] = useState(false)
  const [saving, setSaving] = useState(false)
  const [documentNo, setDocumentNo] = useState('')
  const [documentDate, setDocumentDate] = useState('')
  const [lines, setLines] = useState<EditLine[]>([])
  const [error, setError] = useState('')
  const [scanInfo, setScanInfo] = useState<{ supplierName?: string; grandTotal?: number; warning?: string } | null>(null)
  const [matching, setMatching] = useState(false)
  const [matchSheetId, setMatchSheetId] = useState<string | null>(null)
  const rematchTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    let active = true
    listSuppliers()
      .then((rows) => {
        if (active) setSuppliers(rows)
      })
      .catch(() => {
        if (active) setError(t('supplierImport.listLoadFailed'))
      })
      .finally(() => {
        if (active) setLoadingSuppliers(false)
      })
    return () => {
      active = false
    }
  }, [])

  const selectedSupplier = suppliers.find((s) => s.id === supplierId) ?? null
  const selectedLines = useMemo(() => lines.filter((l) => l.selected), [lines])
  const totalPurchase = useMemo(
    () => selectedLines.reduce((sum, l) => sum + l.unitPrice * l.quantity, 0),
    [selectedLines],
  )
  /** PDF'den gelen ama henüz eşleştirme kararı verilmemiş seçili satırlar */
  const undecidedLines = useMemo(
    () => selectedLines.filter((l) => l.match && !isDecided(l.match)),
    [selectedLines],
  )
  const matchSheetLine = matchSheetId ? lines.find((l) => l.id === matchSheetId) ?? null : null

  async function runMatching(mapped: EditLine[]) {
    if (!supplierId || mapped.length === 0) return mapped
    setMatching(true)
    try {
      const results = await matchStockLinesApi(
        supplierId,
        mapped.map((l, i) => ({ index: i, name: l.name, rawCode: l.code, brand: l.brand })),
      )
      const byIndex = new Map(results.map((r) => [r.index, r]))
      return mapped.map((l, i) => ({
        ...l,
        match: matchStateFromResult(byIndex.get(i), l.code, l.brand),
      }))
    } catch {
      // Eşleştirme servisi çalışmazsa satırlar yine de düzenlenebilir; kullanıcı karar verir
      return mapped.map((l) => ({ ...l, match: matchStateFromResult(undefined, l.code, l.brand) }))
    } finally {
      setMatching(false)
    }
  }

  function decideLine(id: string, decision: StockMatchDecision) {
    setLines((prev) =>
      prev.map((l) => (l.id === id && l.match ? { ...l, match: { ...l.match, decision } } : l)),
    )
  }

  function setManufacturerCode(id: string, code: string) {
    setLines((prev) =>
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

  function scheduleRematch(id: string, rawCode: string, lineName: string, brand?: string) {
    if (!supplierId) return
    if (rematchTimer.current) clearTimeout(rematchTimer.current)
    rematchTimer.current = setTimeout(() => {
      void (async () => {
        try {
          const results = await matchStockLinesApi(supplierId, [
            { index: 0, name: lineName, rawCode: rawCode || undefined, brand },
          ])
          const r = results[0]
          setLines((prev) =>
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

  function confirmAllUndecidedAsNew() {
    setLines((prev) =>
      prev.map((l) =>
        l.selected && l.match && !l.match.decision && l.match.status !== 'multiple'
          ? { ...l, match: { ...l.match, decision: { kind: 'new' } } }
          : l,
      ),
    )
  }

  async function pickAndScanPdf() {
    if (!supplierId) {
      Alert.alert(t('common.supplier'), t('alerts.pickSupplier'))
      return
    }
    setError('')
    try {
      const picked = await DocumentPicker.getDocumentAsync({
        type: 'application/pdf',
        copyToCacheDirectory: true,
        multiple: false,
      })
      if (picked.canceled || !picked.assets?.[0]) return

      const asset = picked.assets[0]
      setScanning(true)
      const base64 = await readUriAsBase64(asset.uri)
      const result = await scanInvoiceApi(base64, asset.mimeType ?? 'application/pdf')
      if (!result.lines.length) {
        setError(t('supplierImport.noLinesPdf'))
        return
      }
      if (result.documentNo) setDocumentNo((prev) => prev || result.documentNo || '')
      if (result.documentDate) setDocumentDate((prev) => prev || result.documentDate || '')
      setScanInfo({
        supplierName: result.supplierName,
        grandTotal: result.grandTotal,
        warning: result.warning,
      })
      const mapped: EditLine[] = result.lines.map((l) => {
        const codes = applyPdfLineCodes(l.name, l.code, l.brand)
        return {
          ...l,
          name: codes.name,
          code: codes.rawCode,
          brand: codes.brand ?? l.brand,
          id: uid(),
          selected: true,
          salePrice: l.unitPrice,
          category: 'diger' as StockCategory,
        }
      })
      const matched = await runMatching(mapped)
      // Dolu satır varsa PDF sonuçlarını ekle; yoksa listeyi değiştir
      setLines((prev) => (prev.some((p) => p.name.trim()) ? [...prev, ...matched] : matched))
      setStep('review')
    } catch (e) {
      setError(e instanceof Error ? e.message : t('supplierImport.pdfFailed'))
    } finally {
      setScanning(false)
    }
  }

  function updateLine(id: string, patch: Partial<EditLine>) {
    setLines((prev) => prev.map((l) => (l.id === id ? { ...l, ...patch } : l)))
  }

  function addManualLine() {
    setLines((prev) => [...prev, emptyLine()])
    setStep('review')
    setError('')
  }

  function startManualEntry() {
    setDocumentNo('')
    setDocumentDate('')
    setLines([emptyLine()])
    setStep('review')
    setError('')
  }

  function removeLine(id: string) {
    setLines((prev) => {
      const next = prev.filter((l) => l.id !== id)
      return next.length > 0 ? next : [emptyLine()]
    })
  }

  async function handleSave() {
    if (!supplierId) return
    const toSave = selectedLines.filter((l) => l.name.trim().length >= 2 && l.unitPrice >= 0)
    if (toSave.length === 0) {
      Alert.alert(t('supplierImport.noRows'), t('supplierImport.needRow'))
      return
    }
    const pending = toSave.filter((l) => l.match && !isDecided(l.match))
    if (pending.length > 0) {
      Alert.alert(t('supplierImport.matchWait'), t('supplierImport.matchWaitBody', { n: pending.length }))
      return
    }
    setSaving(true)
    setError('')
    try {
      const res = await importPurchaseApi(
        supplierId,
        toSave.map((l) => {
          const d = l.match?.decision
          return {
            name: l.name.trim(),
            quantity: Math.max(1, l.quantity),
            unitPrice: l.unitPrice,
            salePrice: l.salePrice > 0 ? l.salePrice : l.unitPrice,
            category: l.category,
            code: l.match?.rawCode || l.code || undefined,
            stockProductId: d?.kind === 'existing' ? d.stockId : undefined,
            manufacturerCode: l.match?.manufacturerCode?.trim() || undefined,
            brand: l.brand,
          }
        }),
        documentNo || undefined,
        documentDate || undefined,
      )
      await onDone()
      Alert.alert(
        t('supplierImport.importOk'),
        t('supplierImport.importOkBody', {
          created: res.createdCount,
          updated: res.updatedCount,
          total: formatCurrency(res.totalPurchase),
        }),
      )
    } catch (e) {
      setError(e instanceof Error ? e.message : t('supplierImport.saveFailed'))
    } finally {
      setSaving(false)
    }
  }

  return (
    <View className="flex-1">
      <View className="flex-row items-center gap-3 bg-background px-5 pb-3 pt-3">
        <Pressable
          onPress={() => {
            if (step === 'review') setStep('pdf')
            else if (step === 'pdf') setStep('supplier')
            else onCancel()
          }}
          className="h-11 w-11 items-center justify-center rounded-xl bg-secondary"
        >
          <ArrowLeft size={20} color={colors.secondaryForeground} />
        </Pressable>
        <View className="flex-1">
          <Text className="text-xl font-extrabold tracking-tight text-foreground">
            {t('supplierImport.title')}
          </Text>
          <Text className="text-xs text-muted-foreground">
            {step === 'supplier'
              ? t('supplierImport.step1')
              : step === 'pdf'
                ? t('supplierImport.step2')
                : t('supplierImport.step3')}
          </Text>
        </View>
      </View>

      {step === 'supplier' && (
        <ScrollView
          className="flex-1"
          contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 24 }}
          keyboardShouldPersistTaps="handled"
        >
          <Text className="mt-2 text-sm text-muted-foreground">
            {t('supplierImport.pickSupplierHint')}
          </Text>
          {loadingSuppliers ? (
            <ActivityIndicator className="mt-10" color={colors.primary} />
          ) : suppliers.length === 0 ? (
            <View className="mt-8 rounded-2xl border border-border bg-card p-4">
              <Text className="text-sm text-muted-foreground">
                {t('supplierImport.noSuppliers')}
              </Text>
            </View>
          ) : (
            <View className="mt-4 flex flex-col gap-2">
              {suppliers.map((s) => {
                const active = s.id === supplierId
                return (
                  <Pressable
                    key={s.id}
                    onPress={() => setSupplierId(s.id)}
                    className={cn(
                      'flex-row items-center gap-3 rounded-2xl border bg-card p-4',
                      active ? 'border-primary' : 'border-border',
                    )}
                    style={cardShadow}
                  >
                    <View className="h-10 w-10 items-center justify-center rounded-xl bg-secondary">
                      <Truck size={20} color={colors.secondaryForeground} />
                    </View>
                    <View className="flex-1">
                      <Text className="text-base font-bold text-foreground">{s.name}</Text>
                      <Text className="text-xs text-muted-foreground">
                        {t('supplierImport.balance', { amount: formatCurrency(s.balance) })}
                      </Text>
                    </View>
                    {active && <Check size={18} color={colors.primary} strokeWidth={2.5} />}
                  </Pressable>
                )
              })}
            </View>
          )}
          {error ? (
            <Text className="mt-3 text-sm font-semibold text-destructive">{error}</Text>
          ) : null}
          <Pressable
            disabled={!supplierId}
            onPress={() => setStep('pdf')}
            className={cn(
              'mt-6 h-14 items-center justify-center rounded-xl bg-primary',
              !supplierId && 'opacity-40',
            )}
          >
            <Text className="text-base font-extrabold text-primary-foreground">{t('supplierImport.continue')}</Text>
          </Pressable>
        </ScrollView>
      )}

      {step === 'pdf' && (
        <View className="flex-1 px-5 pt-2">
          <View className="rounded-2xl border border-border bg-card p-4" style={cardShadow}>
            <Text className="text-sm font-semibold text-muted-foreground">{t('common.supplier')}</Text>
            <Text className="mt-1 text-base font-bold text-foreground">
              {selectedSupplier?.name ?? '—'}
            </Text>
          </View>
          <Pressable
            onPress={pickAndScanPdf}
            disabled={scanning}
            className={cn(
              'mt-5 items-center rounded-3xl border border-dashed border-primary/40 bg-primary/5 px-6 py-8',
              scanning && 'opacity-70',
            )}
          >
            {scanning ? (
              <>
                <ActivityIndicator color={colors.primary} />
                <Text className="mt-3 text-sm font-semibold text-primary">{t('supplierImport.pdfReading')}</Text>
              </>
            ) : (
              <>
                <View className="h-14 w-14 items-center justify-center rounded-2xl bg-primary/15">
                  <FileText size={28} color={colors.primary} />
                </View>
                <Text className="mt-3 text-lg font-extrabold text-foreground">{t('supplierImport.uploadPdf')}</Text>
                <Text className="mt-1 text-center text-sm text-muted-foreground">{t('supplierImport.uploadPdfSub')}</Text>
              </>
            )}
          </Pressable>

          <Pressable
            onPress={startManualEntry}
            disabled={scanning}
            className="mt-3 items-center rounded-3xl border border-border bg-card px-6 py-8"
            style={cardShadow}
          >
            <View className="h-14 w-14 items-center justify-center rounded-2xl bg-secondary">
              <Keyboard size={28} color={colors.secondaryForeground} />
            </View>
            <Text className="mt-3 text-lg font-extrabold text-foreground">{t('supplierImport.manualRow')}</Text>
            <Text className="mt-1 text-center text-sm text-muted-foreground">{t('supplierImport.manualRowSub')}</Text>
          </Pressable>

          {error ? (
            <Text className="mt-4 text-sm font-semibold text-destructive">{error}</Text>
          ) : null}
        </View>
      )}

      {step === 'review' && (
        <KeyboardAwareScrollView
          className="flex-1"
          contentContainerStyle={{ paddingHorizontal: 20 }}
          basePaddingBottom={40}
        >
          <View className="mt-1 rounded-2xl border border-border bg-card p-4" style={cardShadow}>
            <Text className="text-sm font-semibold text-foreground">{selectedSupplier?.name}</Text>
            <Text className="mt-1 text-xs text-muted-foreground">
              {t('supplierImport.linesSummary', {
                n: selectedLines.length,
                amount: formatCurrency(totalPurchase),
              })}
            </Text>
            {(documentNo || documentDate) && (
              <Text className="mt-1 text-xs text-muted-foreground">
                {[documentNo && t('supplierImport.invoiceDoc', { no: documentNo }), documentDate]
                  .filter(Boolean)
                  .join(' · ')}
              </Text>
            )}
            {scanInfo?.supplierName || scanInfo?.grandTotal ? (
              <Text className="mt-1 text-xs text-muted-foreground">
                {[
                  scanInfo.supplierName && t('supplierImport.invoicePrefix', { name: scanInfo.supplierName }),
                  scanInfo.grandTotal != null &&
                    t('supplierImport.invoiceTotal', { amount: formatCurrency(scanInfo.grandTotal) }),
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </Text>
            ) : null}
            {scanInfo?.warning ? (
              <View className="mt-2 flex-row items-start gap-2 rounded-xl bg-amber-100 px-3 py-2">
                <AlertTriangle size={14} color="#92400e" />
                <Text className="flex-1 text-xs font-semibold text-amber-800">{scanInfo.warning}</Text>
              </View>
            ) : null}
          </View>

          {matching ? (
            <View className="mt-3 flex-row items-center gap-2 rounded-2xl border border-border bg-card px-4 py-3">
              <ActivityIndicator color={colors.primary} />
              <Text className="text-sm font-semibold text-muted-foreground">{t('supplierImport.matchingStock')}</Text>
            </View>
          ) : undecidedLines.length > 0 ? (
            <View className="mt-3 rounded-2xl border border-amber-200 bg-amber-50 p-3">
              <Text className="text-sm font-bold text-amber-900">
                {t('supplierImport.matchPending', { n: undecidedLines.length })}
              </Text>
              <Text className="mt-1 text-xs text-amber-800">{t('supplierImport.matchHint')}</Text>
              {undecidedLines.some((l) => l.match?.status !== 'multiple') && (
                <Pressable
                  onPress={confirmAllUndecidedAsNew}
                  className="mt-3 h-11 items-center justify-center rounded-xl bg-amber-600"
                >
                  <Text className="text-sm font-extrabold text-white">
                    {t('supplierImport.bulkNewStock', {
                      n: undecidedLines.filter((l) => l.match?.status !== 'multiple').length,
                    })}
                  </Text>
                </Pressable>
              )}
            </View>
          ) : null}

          <View className="mt-3 flex-row gap-2">
            <TextField
              label={t('supplierImport.docNoOptional')}
              value={documentNo}
              onChange={setDocumentNo}
              placeholder={t('supplierImport.invoiceNoPh')}
              className="flex-1"
            />
          </View>
          <View className="mt-2">
            <TextField
              label={t('supplierImport.docDateOptional')}
              value={documentDate}
              onChange={setDocumentDate}
              placeholder={t('supplierImport.docDatePh')}
            />
          </View>

          <View className="mt-3 flex flex-col gap-3">
            {lines.map((l, index) => (
              <View key={l.id} className="rounded-2xl border border-border bg-card p-3" style={cardShadow}>
                <View className="mb-2 flex-row items-center gap-2">
                  <Pressable
                    onPress={() => updateLine(l.id, { selected: !l.selected })}
                    className="flex-1 flex-row items-center gap-2"
                  >
                    <View
                      className={cn(
                        'h-5 w-5 items-center justify-center rounded border',
                        l.selected ? 'border-primary bg-primary' : 'border-border',
                      )}
                    >
                      {l.selected && (
                        <Check size={12} color={colors.primaryForeground} strokeWidth={3} />
                      )}
                    </View>
                    <Text className="text-sm font-bold text-foreground">
                      {t('supplierImport.rowN', { n: index + 1 })}
                      {l.name.trim() ? ` · ${l.name.trim()}` : ''}
                    </Text>
                  </Pressable>
                  <Pressable
                    onPress={() => removeLine(l.id)}
                    className="h-9 w-9 items-center justify-center rounded-lg bg-destructive/10"
                  >
                    <Trash2 size={16} color={colors.destructive} />
                  </Pressable>
                </View>
                <PdfCodeFields
                  rawCode={l.match?.rawCode || l.code || ''}
                  stockCode={l.match?.manufacturerCode || ''}
                  onRawCode={(v) => {
                    updateLine(l.id, {
                      code: v,
                      match: l.match
                        ? {
                            ...l.match,
                            rawCode: v,
                            manufacturerCode: suggestStockCodeFromRaw(v, l.brand) || v,
                          }
                        : matchStateFromResult(undefined, v, l.brand),
                    })
                    scheduleRematch(l.id, v, l.name, l.brand)
                  }}
                  onStockCode={(v) => {
                    setManufacturerCode(l.id, v)
                    scheduleRematch(l.id, v || l.code || '', l.name, l.brand)
                  }}
                />
                <TextField
                  label={t('supplierImport.productName')}
                  value={l.name}
                  onChange={(v) => updateLine(l.id, { name: v })}
                  placeholder={t('supplierImport.productNamePh')}
                  required
                />
                {l.match ? (
                  <MatchBadge
                    match={l.match}
                    onPress={() => setMatchSheetId(l.id)}
                  />
                ) : null}
                {l.warning ? (
                  <View className="mb-2 flex-row items-start gap-2 rounded-lg bg-amber-50 px-2 py-1.5">
                    <AlertTriangle size={12} color="#92400e" />
                    <Text className="flex-1 text-[11px] font-semibold text-amber-800">{l.warning}</Text>
                  </View>
                ) : null}
                <View className="mt-2 flex-row gap-2">
                  <View className="flex-1">
                    <TextField
                      label={t('supplierImport.qtyLabel')}
                      value={String(l.quantity)}
                      inputMode="numeric"
                      onChange={(v) =>
                        updateLine(l.id, {
                          quantity: Math.max(1, parseInt(v.replace(/\D/g, ''), 10) || 1),
                        })
                      }
                    />
                  </View>
                  <View className="flex-1">
                    <TextField
                      label={t('supplierImport.purchase')}
                      value={l.unitPrice ? String(l.unitPrice) : ''}
                      inputMode="numeric"
                      onChange={(v) => {
                        const unitPrice = Number(v.replace(',', '.')) || 0
                        updateLine(l.id, {
                          unitPrice,
                          salePrice: l.salePrice === 0 || l.salePrice === l.unitPrice ? unitPrice : l.salePrice,
                        })
                      }}
                      placeholder="0"
                    />
                  </View>
                  <View className="flex-1">
                    <TextField
                      label={t('supplierImport.sale')}
                      value={l.salePrice ? String(l.salePrice) : ''}
                      inputMode="numeric"
                      onChange={(v) =>
                        updateLine(l.id, { salePrice: Number(v.replace(',', '.')) || 0 })
                      }
                      placeholder="0"
                    />
                  </View>
                </View>
                <View className="mt-2">
                  <SelectField
                    label={t('supplierImport.categoryLabel')}
                    value={l.category}
                    options={categoryOptions}
                    onChange={(v) => updateLine(l.id, { category: v as StockCategory })}
                  />
                </View>
              </View>
            ))}
          </View>

          <Pressable
            onPress={addManualLine}
            className="mt-3 h-12 flex-row items-center justify-center gap-2 rounded-xl border border-border bg-secondary"
          >
            <Plus size={18} color={colors.secondaryForeground} />
            <Text className="text-sm font-bold text-secondary-foreground">{t('supplierImport.addRow')}</Text>
          </Pressable>

          {error ? (
            <Text className="mt-3 text-sm font-semibold text-destructive">{error}</Text>
          ) : null}

          <Pressable
            onPress={handleSave}
            disabled={
              saving ||
              matching ||
              undecidedLines.length > 0 ||
              selectedLines.filter((l) => l.name.trim().length >= 2).length === 0
            }
            className={cn(
              'mt-5 h-14 items-center justify-center rounded-xl bg-accent',
              (saving ||
                matching ||
                undecidedLines.length > 0 ||
                selectedLines.filter((l) => l.name.trim().length >= 2).length === 0) &&
                'opacity-60',
            )}
          >
            {saving ? (
              <ActivityIndicator color={colors.accentForeground} />
            ) : (
              <Text className="text-base font-extrabold text-accent-foreground">
                {undecidedLines.length > 0
                  ? t('supplierImport.matchFirst', { n: undecidedLines.length })
                  : t('supplierImport.saveStock', { amount: formatCurrency(totalPurchase) })}
              </Text>
            )}
          </Pressable>

          <Pressable onPress={pickAndScanPdf} className="mt-3 h-12 items-center justify-center">
            <Text className="text-sm font-semibold text-primary">{t('supplierImport.pdfReadAdd')}</Text>
          </Pressable>
        </KeyboardAwareScrollView>
      )}

      {matchSheetLine?.match ? (
        <StockMatchSheet
          visible
          onClose={() => setMatchSheetId(null)}
          lineName={matchSheetLine.name}
          match={matchSheetLine.match}
          mode="import"
          onDecide={(d) => decideLine(matchSheetLine.id, d)}
          onManufacturerCodeChange={(c) => setManufacturerCode(matchSheetLine.id, c)}
        />
      ) : null}
    </View>
  )
}

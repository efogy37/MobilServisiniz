import { useEffect, useState } from 'react'
import {
  ActivityIndicator,
  Alert,
  Pressable,
  RefreshControl,
  ScrollView,
  Text,
  View,
} from 'react-native'
import {
  Camera,
  Clock,
  Wrench,
  CheckCircle2,
  ArrowRight,
  Landmark,
  Banknote,
  AlertTriangle,
} from 'lucide-react-native'
import { STATUS_LABELS as JOB_STATUS_LABELS, type JobStatus, type Vehicle } from '@/lib/types'
import { VehicleCard, cardShadow } from '@/components/vehicle-card'
import { formatDate, formatCurrency, formatDaysWaiting, formatVisitLabel } from '@/lib/format'
import { colors } from '@/lib/theme'
import { cn } from '@/lib/utils'
import { TextField } from '@/components/form-field'
import { AppSheet, SheetCancelButton } from '@/components/app-modal'
import {
  getCashToday,
  getPaymentsPending,
  getShopPaymentInfo,
  loadDashboardStats,
  updateShopPaymentInfo,
  type CashTodayReport,
  type CurrentUser,
  type DashboardStats,
  type PaymentPendingItem,
  type PaymentsPendingReport,
  type ShopLicense,
  type ShopPaymentInfo,
} from '@/lib/api'
import { t } from '@/i18n'

type IconType = typeof Clock

function dashStatusLabels(): Record<'bekliyor' | 'islemde' | 'tamamlandi', string> {
  return {
    bekliyor: t('dashboard.waitingVehicles'),
    islemde: t('dashboard.inProgressVehicles'),
    tamamlandi: t('dashboard.completedVehicles'),
  }
}

function dashEmptyLabels(): Record<'bekliyor' | 'islemde' | 'tamamlandi', string> {
  return {
    bekliyor: t('dashboard.emptyWaiting'),
    islemde: t('dashboard.emptyInProgress'),
    tamamlandi: t('dashboard.emptyCompleted'),
  }
}

const OVERDUE_AFTER_DAYS = 7

function isOverdueWaiting(days?: number | null) {
  const n = days != null ? Math.trunc(Number(days)) : NaN
  return Number.isFinite(n) && n > OVERDUE_AFTER_DAYS
}

function matchesDashboardFilter(status: JobStatus, filter: JobStatus) {
  if (filter === 'tamamlandi') {
    return (
      status === 'tamamlandi' || status === 'teslim_edildi' || status === 'odeme_tamamlandi'
    )
  }
  return status === filter
}

export function Dashboard({
  vehicles,
  userName,
  currentUser,
  license,
  onLogout: _onLogout,
  onOpenVehicle,
  onOpenPendingWorkOrder,
  onNewVehicle,
  onSeeAll,
  onRefresh,
}: {
  vehicles: Vehicle[]
  userName: string
  currentUser: CurrentUser | null
  license?: ShopLicense | null
  onLogout: () => void
  onOpenVehicle: (id: string) => void
  onOpenPendingWorkOrder: (workOrderId: string, vehicleId: string) => void
  onNewVehicle: () => void
  onSeeAll: () => void
  onRefresh?: () => Promise<void>
}) {
  /** Personel finansal özet / IBAN görmez; admin ve usta görür. */
  const canSeeFinance = currentUser?.role === 'admin' || currentUser?.role === 'usta'
  const [activeFilter, setActiveFilter] = useState<'bekliyor' | 'islemde' | 'tamamlandi' | null>(
    null,
  )
  const bekleyen = vehicles.filter((v) => v.status === 'bekliyor').length
  const islemde = vehicles.filter((v) => v.status === 'islemde').length
  const tamamlanan = vehicles.filter(
    (v) =>
      v.status === 'tamamlandi' ||
      v.status === 'teslim_edildi' ||
      v.status === 'odeme_tamamlandi',
  ).length
  // Teslim edilmemiş iş emirleri = şu an serviste olanlar (tüm kayıtlı araçlar değil)
  const inService = vehicles.filter((v) => v.status !== 'teslim_edildi').length
  const recent = activeFilter
    ? vehicles.filter((v) => matchesDashboardFilter(v.status, activeFilter)).slice(0, 20)
    : vehicles.slice(0, 4)

  function toggleFilter(status: 'bekliyor' | 'islemde' | 'tamamlandi') {
    setActiveFilter((current) => (current === status ? null : status))
  }

  const [stats, setStats] = useState<DashboardStats | null>(null)
  const [statsError, setStatsError] = useState(false)
  const [refreshing, setRefreshing] = useState(false)
  const [refreshTick, setRefreshTick] = useState(0)
  const [paymentInfo, setPaymentInfo] = useState<ShopPaymentInfo | null>(null)
  const [ibanOpen, setIbanOpen] = useState(false)
  const [pending, setPending] = useState<PaymentsPendingReport | null>(null)
  const [cashToday, setCashToday] = useState<CashTodayReport | null>(null)
  const [pendingOpen, setPendingOpen] = useState(false)
  const overduePendingCount = pending?.items.filter((i) => isOverdueWaiting(i.daysWaiting)).length ?? 0

  useEffect(() => {
    loadDashboardStats()
      .then((s) => {
        setStats(s)
        setStatsError(false)
      })
      .catch(() => {
        setStats(null)
        setStatsError(true)
      })
  }, [refreshTick])

  useEffect(() => {
    if (!canSeeFinance) {
      setPaymentInfo(null)
      return
    }
    getShopPaymentInfo()
      .then(setPaymentInfo)
      .catch(() => setPaymentInfo(null))
  }, [refreshTick, canSeeFinance])

  useEffect(() => {
    if (!canSeeFinance) {
      setPending(null)
      setCashToday(null)
      return
    }
    getPaymentsPending()
      .then(setPending)
      .catch(() => setPending(null))
    getCashToday()
      .then(setCashToday)
      .catch(() => setCashToday(null))
  }, [refreshTick, canSeeFinance])

  async function handleRefresh() {
    setRefreshing(true)
    try {
      if (onRefresh) await onRefresh()
      setRefreshTick((t) => t + 1)
    } finally {
      setRefreshing(false)
    }
  }

  return (
    <ScrollView
      className="flex-1"
      contentContainerStyle={{ paddingBottom: 24 }}
      showsVerticalScrollIndicator={false}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={handleRefresh} />}
    >
      {license?.licenseStatus === 'warning' ? (
        <View className="mx-5 mt-4 rounded-2xl border border-amber-500/40 bg-amber-500/15 px-4 py-3">
          <Text className="text-sm font-bold text-amber-800">
            {t('dashboard.licenseExpiring', { days: license.daysRemaining ?? '?' })}
            {license.licenseExpiresAt
              ? ` (${formatDate(license.licenseExpiresAt)})`
              : ''}
          </Text>
          <Text className="mt-1 text-xs text-amber-900/80">
            {t('dashboard.licenseRenew')}
          </Text>
        </View>
      ) : null}

      <View className="mx-5 mt-4 rounded-3xl border border-border bg-card px-5 py-5" style={cardShadow}>
        <View className="flex-row items-start gap-3">
          <View className="min-w-0 flex-1">
            <Text className="text-sm font-medium text-muted-foreground">
              {formatDate(new Date().toISOString())}
            </Text>
            <Text className="mt-1 text-2xl font-extrabold tracking-tight text-foreground">
              {t('dashboard.greeting', { name: userName })}
            </Text>
            <Text className="mt-1 text-sm text-muted-foreground">
              {t('dashboard.inServiceToday', { n: inService })}
            </Text>
          </View>
          {canSeeFinance ? (
            <Pressable
              onPress={() => setIbanOpen(true)}
              accessibilityLabel={
                paymentInfo?.bankIban ? t('dashboard.ibanEdit') : t('dashboard.ibanAdd')
              }
              className="mt-0.5 h-11 flex-row items-center gap-1.5 rounded-xl border border-border bg-primary/10 px-3 active:opacity-80"
            >
              <Landmark size={16} color={colors.primary} />
              <Text className="text-xs font-extrabold text-primary">
                {paymentInfo?.bankIban ? t('dashboard.ibanEdit') : t('dashboard.ibanAdd')}
              </Text>
            </Pressable>
          ) : null}
        </View>

        <View className="mt-5 flex-row gap-3">
          <Stat
            icon={Clock}
            label={t('dashboard.waiting')}
            value={bekleyen}
            active={activeFilter === 'bekliyor'}
            onPress={() => toggleFilter('bekliyor')}
          />
          <Stat
            icon={Wrench}
            label={t('dashboard.inProgress')}
            value={islemde}
            active={activeFilter === 'islemde'}
            onPress={() => toggleFilter('islemde')}
          />
          <Stat
            icon={CheckCircle2}
            label={t('dashboard.done')}
            value={tamamlanan}
            active={activeFilter === 'tamamlandi'}
            onPress={() => toggleFilter('tamamlandi')}
          />
        </View>

        {stats ? (
          <View className="mt-3 rounded-xl border border-border bg-secondary/70 px-4 py-2.5">
            <Text className="text-xs font-semibold text-secondary-foreground">
              {t('dashboard.monthSummary', {
                vehicles: stats.monthVehiclesServiced,
                ops: stats.monthOperations,
              })}
            </Text>
          </View>
        ) : statsError ? (
          <View className="mt-3 rounded-xl border border-destructive/30 bg-destructive/10 px-4 py-2.5">
            <Text className="text-xs font-semibold text-destructive">
              {t('dashboard.monthSummaryError')}
            </Text>
          </View>
        ) : null}

        {canSeeFinance && cashToday ? (
          <View className="mt-3 rounded-xl border border-border bg-secondary/70 px-4 py-2.5">
            <Text className="text-xs font-semibold text-secondary-foreground">
              {t('dashboard.cashToday')}: {formatCurrency(cashToday.total)}
            </Text>
            <Text className="mt-1 text-[11px] text-muted-foreground">
              {t('pay.nakit')} {formatCurrency(cashToday.nakit)} · {t('pay.kart')}{' '}
              {formatCurrency(cashToday.kart)} · {t('pay.havale')} {formatCurrency(cashToday.havale)}
            </Text>
          </View>
        ) : null}

        {canSeeFinance ? (
          <Pressable
            onPress={() => setPendingOpen(true)}
            className={cn(
              'mt-3 flex-row items-center gap-3 rounded-xl border bg-card px-4 py-3 active:opacity-90',
              overduePendingCount > 0 ? 'border-destructive/40' : 'border-border',
            )}
          >
            <View
              className={cn(
                'h-10 w-10 items-center justify-center rounded-xl',
                overduePendingCount > 0 ? 'bg-destructive/15' : 'bg-accent/15',
              )}
            >
              {overduePendingCount > 0 ? (
                <AlertTriangle size={18} color={colors.destructive} />
              ) : (
                <Banknote size={18} color={colors.accent} />
              )}
            </View>
            <View className="min-w-0 flex-1">
              <Text className="text-sm font-extrabold text-foreground">{t('dashboard.pendingPayments')}</Text>
              <Text className="mt-0.5 text-xs text-muted-foreground">
                {pending
                  ? pending.count > 0
                    ? t('dashboard.pendingSummary', {
                        n: pending.count,
                        amount: formatCurrency(pending.totalRemaining),
                      })
                    : t('dashboard.pendingNone')
                  : t('common.loading')}
              </Text>
              {overduePendingCount > 0 ? (
                <Text className="mt-0.5 text-[11px] font-bold text-destructive">
                  {t('dashboard.pendingOverdue', { n: overduePendingCount })}
                </Text>
              ) : null}
            </View>
            <ArrowRight size={16} color={colors.mutedForeground} />
          </Pressable>
        ) : null}
      </View>

      <View className="px-5">
        <Pressable
          onPress={onNewVehicle}
          className="mt-5 flex-row items-center gap-4 rounded-2xl bg-accent p-5 active:opacity-95"
          style={accentShadow}
        >
          <View className="h-14 w-14 items-center justify-center rounded-2xl bg-accent-foreground/15">
            <Camera size={32} color={colors.accentForeground} strokeWidth={2.2} />
          </View>
          <View className="flex-1">
            <Text className="text-lg font-extrabold text-accent-foreground">
              {t('dashboard.newVehicleCta')}
            </Text>
            <Text className="text-sm text-accent-foreground/85">
              {t('dashboard.newVehicleHint')}
            </Text>
          </View>
          <ArrowRight size={24} color={colors.accentForeground} />
        </Pressable>

        <View className="mt-6 flex-row items-center justify-between">
          <Text className="text-lg font-extrabold text-foreground">
            {activeFilter ? dashStatusLabels()[activeFilter] : t('dashboard.recentVehicles')}
          </Text>
          {activeFilter ? (
            <Pressable onPress={() => setActiveFilter(null)}>
              <Text className="text-sm font-semibold text-primary">{t('dashboard.clearFilter')}</Text>
            </Pressable>
          ) : (
            <Pressable onPress={onSeeAll}>
              <Text className="text-sm font-semibold text-primary">{t('dashboard.seeAll')}</Text>
            </Pressable>
          )}
        </View>

        {recent.length === 0 ? (
          <View className="mt-3 rounded-2xl border border-border bg-card p-4">
            <Text className="text-sm text-muted-foreground">
              {activeFilter
                ? dashEmptyLabels()[activeFilter]
                : t('dashboard.emptyRecent')}
            </Text>
          </View>
        ) : (
          <View className="mt-3 flex flex-col gap-3">
            {recent.map((v) => (
              <VehicleCard
                key={v.id}
                vehicle={v}
                onPress={() => onOpenVehicle(v.id)}
              />
            ))}
          </View>
        )}
      </View>

      <IbanEditSheet
        visible={ibanOpen}
        initial={paymentInfo}
        onClose={() => setIbanOpen(false)}
        onSaved={(info) => {
          setPaymentInfo(info)
          setIbanOpen(false)
        }}
      />

      <PendingPaymentsSheet
        visible={pendingOpen}
        items={pending?.items ?? []}
        totalRemaining={pending?.totalRemaining ?? 0}
        onClose={() => setPendingOpen(false)}
        onOpenItem={(item) => {
          setPendingOpen(false)
          onOpenPendingWorkOrder(item.workOrderId, item.vehicleId)
        }}
      />
    </ScrollView>
  )
}

function PendingPaymentsSheet({
  visible,
  items,
  totalRemaining,
  onClose,
  onOpenItem,
}: {
  visible: boolean
  items: PaymentPendingItem[]
  totalRemaining: number
  onClose: () => void
  onOpenItem: (item: PaymentPendingItem) => void
}) {
  return (
    <AppSheet
      visible={visible}
      onClose={onClose}
      title={t('dashboard.pendingTitle')}
      subtitle={
        items.length > 0
          ? t('dashboard.pendingSheetSummary', {
              n: items.length,
              amount: formatCurrency(totalRemaining),
            })
          : t('dashboard.pendingSheetEmpty')
      }
    >
      {items.length === 0 ? (
        <Text className="py-4 text-sm text-muted-foreground">{t('dashboard.pendingListEmpty')}</Text>
      ) : (
        <View className="gap-2">
          {items.map((item) => {
            const waitingLabel = formatDaysWaiting(item.daysWaiting)
            const overdue = isOverdueWaiting(item.daysWaiting)
            const days = item.daysWaiting != null ? Math.trunc(Number(item.daysWaiting)) : 0
            return (
            <Pressable
              key={item.workOrderId}
              onPress={() => onOpenItem(item)}
              className={cn(
                'rounded-2xl border bg-secondary/50 px-4 py-3 active:opacity-90',
                overdue ? 'border-destructive/40' : 'border-border',
              )}
            >
              <View className="flex-row items-center justify-between gap-2">
                <View className="min-w-0 flex-1 flex-row items-center gap-2">
                  <Text className="font-mono text-sm font-extrabold text-foreground">
                    {item.plate}
                  </Text>
                  {item.visitNumber != null && item.visitNumber > 1 ? (
                    <Text className="text-[11px] font-bold text-muted-foreground">
                      {formatVisitLabel(item.visitNumber)}
                    </Text>
                  ) : null}
                  {overdue ? (
                    <View className="flex-row items-center gap-1 rounded-full bg-destructive/12 px-2 py-0.5">
                      <AlertTriangle size={12} color={colors.destructive} />
                      <Text className="text-[11px] font-extrabold text-destructive">
                        {t('dashboard.daysOverdue', { n: days })}
                      </Text>
                    </View>
                  ) : null}
                </View>
                <Text className="text-sm font-extrabold text-accent">
                  {formatCurrency(item.remaining)}
                </Text>
              </View>
              <Text className="mt-1 text-xs text-muted-foreground" numberOfLines={1}>
                {item.customerName} · {JOB_STATUS_LABELS[item.status]}
              </Text>
              <Text
                className={cn(
                  'mt-0.5 text-[11px]',
                  overdue ? 'font-bold text-destructive' : 'text-muted-foreground',
                )}
              >
                {item.pendingSince ? formatDate(item.pendingSince) : '—'}
                {waitingLabel ? ` · ${waitingLabel}` : ''}
              </Text>
              <Text className="mt-0.5 text-[11px] text-muted-foreground">
                {t('dashboard.totalPaidLine', {
                  total: formatCurrency(item.grandTotal),
                  paid: formatCurrency(item.paidTotal),
                })}
              </Text>
            </Pressable>
            )
          })}
        </View>
      )}
      <SheetCancelButton onPress={onClose} />
    </AppSheet>
  )
}

function IbanEditSheet({
  visible,
  initial,
  onClose,
  onSaved,
}: {
  visible: boolean
  initial: ShopPaymentInfo | null
  onClose: () => void
  onSaved: (info: ShopPaymentInfo) => void
}) {
  const [iban, setIban] = useState('')
  const [bankName, setBankName] = useState('')
  const [holder, setHolder] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!visible) return
    setIban(initial?.bankIban ?? '')
    setBankName(initial?.bankName ?? '')
    setHolder(initial?.accountHolder ?? '')
    setBusy(false)
  }, [visible, initial])

  async function save() {
    const cleaned = iban.replace(/\s+/g, '').toUpperCase()
    if (cleaned && !/^TR\d{24}$/i.test(cleaned)) {
      Alert.alert(t('dashboard.invalidIban'), t('dashboard.invalidIbanBody'))
      return
    }
    setBusy(true)
    try {
      const info = await updateShopPaymentInfo({
        bankIban: cleaned || null,
        bankName: bankName.trim() || null,
        accountHolder: holder.trim() || null,
      })
      onSaved(info)
    } catch (e) {
      Alert.alert(t('alerts.errorTitle'), e instanceof Error ? e.message : t('dashboard.ibanSaveFailed'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <AppSheet
      visible={visible}
      onClose={onClose}
      title={initial?.bankIban ? t('dashboard.ibanEditTitle') : t('dashboard.ibanAdd')}
      subtitle={t('dashboard.ibanShareSubtitle')}
    >
      <View className="gap-3">
        <TextField
          label={t('dashboard.ibanLabel')}
          value={iban}
          onChange={setIban}
          placeholder={t('dashboard.ibanPlaceholder')}
        />
        <TextField
          label={t('dashboard.bankOptional')}
          value={bankName}
          onChange={setBankName}
          placeholder={t('dashboard.bankNamePh')}
        />
        <TextField
          label={t('dashboard.holderOptional')}
          value={holder}
          onChange={setHolder}
          placeholder={t('dashboard.accountTitlePh')}
        />
      </View>
      <Pressable
        onPress={save}
        disabled={busy}
        className="mt-4 h-12 items-center justify-center rounded-xl bg-primary active:opacity-90"
      >
        {busy ? (
          <ActivityIndicator color={colors.primaryForeground} />
        ) : (
          <Text className="text-sm font-extrabold text-primary-foreground">{t('common.save')}</Text>
        )}
      </Pressable>
      <SheetCancelButton onPress={onClose} />
    </AppSheet>
  )
}

function Stat({
  icon: Icon,
  label,
  value,
  active = false,
  onPress,
}: {
  icon: IconType
  label: string
  value: number
  active?: boolean
  onPress: () => void
}) {
  return (
    <Pressable
      onPress={onPress}
      className={
        active
          ? 'flex-1 rounded-2xl border-2 border-primary bg-primary/10 p-3 active:opacity-80'
          : 'flex-1 rounded-2xl border border-border bg-secondary/80 p-3 active:opacity-80'
      }
    >
      <Icon size={20} color={active ? colors.primary : colors.mutedForeground} />
      <Text
        className={
          active
            ? 'mt-2 text-2xl font-extrabold leading-none text-primary'
            : 'mt-2 text-2xl font-extrabold leading-none text-foreground'
        }
      >
        {value}
      </Text>
      <Text
        className={
          active
            ? 'mt-1 text-xs font-medium text-primary'
            : 'mt-1 text-xs font-medium text-muted-foreground'
        }
      >
        {label}
      </Text>
    </Pressable>
  )
}

const accentShadow = {
  shadowColor: '#e07d33',
  shadowOffset: { width: 0, height: 6 },
  shadowOpacity: 0.28,
  shadowRadius: 12,
  elevation: 5,
}


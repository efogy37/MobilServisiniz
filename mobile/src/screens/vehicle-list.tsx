import { useDeferredValue, useMemo, useState } from 'react'
import {
  FlatList,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  Text,
  TextInput,
  View,
} from 'react-native'
import { Search, Plus, CarFront } from 'lucide-react-native'
import { cn } from '@/lib/utils'
import { STATUS_LABELS, type JobStatus, type Vehicle } from '@/lib/types'
import { VehicleCard } from '@/components/vehicle-card'
import { colors, withAlpha } from '@/lib/theme'
import { t } from '@/i18n'

export type VehicleListFilter = 'all' | JobStatus

/** Boş veya geniş aramada ekranda tutulan maksimum satır. */
const LIST_CAP = 80

function vehicleFilters(): { key: VehicleListFilter; label: string }[] {
  return [
    { key: 'all', label: t('common.all') },
    { key: 'bekliyor', label: STATUS_LABELS.bekliyor },
    { key: 'islemde', label: STATUS_LABELS.islemde },
    { key: 'tamamlandi', label: STATUS_LABELS.tamamlandi },
    { key: 'odeme_tamamlandi', label: STATUS_LABELS.odeme_tamamlandi },
    { key: 'teslim_edildi', label: STATUS_LABELS.teslim_edildi },
  ]
}

/** Türkçe I/İ/ı/i tek harfe iner; plaka boşluksuz karşılaştırılır. */
function foldSearch(s: string): string {
  return s
    .replace(/İ/g, 'i')
    .replace(/I/g, 'i')
    .replace(/ı/g, 'i')
    .replace(/Ş/g, 's')
    .replace(/ş/g, 's')
    .replace(/Ğ/g, 'g')
    .replace(/ğ/g, 'g')
    .replace(/Ü/g, 'u')
    .replace(/ü/g, 'u')
    .replace(/Ö/g, 'o')
    .replace(/ö/g, 'o')
    .replace(/Ç/g, 'c')
    .replace(/ç/g, 'c')
    .toLowerCase()
}

function compactPlate(s: string): string {
  return foldSearch(s).replace(/[^a-z0-9]/g, '')
}

type IndexedVehicle = {
  v: Vehicle
  hay: string
  plate: string
}

function indexVehicle(v: Vehicle): IndexedVehicle {
  const plate = compactPlate(v.plate)
  const hay = [
    foldSearch(v.plate),
    plate,
    foldSearch(v.brand),
    foldSearch(v.model),
    foldSearch(v.customer.name),
  ].join(' ')
  return { v, hay, plate }
}

function matchScore(item: IndexedVehicle, q: string, qPlate: string): number {
  if (qPlate && item.plate === qPlate) return 0
  if (qPlate && item.plate.startsWith(qPlate)) return 1
  if (item.hay.startsWith(q)) return 2
  if (qPlate.length >= 2 && item.plate.includes(qPlate)) return 3
  if (item.hay.includes(q)) return 4
  return -1
}

export function VehicleList({
  vehicles,
  onOpenVehicle,
  onNewVehicle,
  initialFilter = 'all',
  onRefresh,
}: {
  vehicles: Vehicle[]
  onOpenVehicle: (id: string) => void
  onNewVehicle: () => void
  /** Dashboard'daki durum kartlarından gelindiğinde önceden seçili filtre. */
  initialFilter?: VehicleListFilter
  onRefresh?: () => Promise<void>
}) {
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<VehicleListFilter>(initialFilter)
  const [refreshing, setRefreshing] = useState(false)
  const deferredQuery = useDeferredValue(query)

  const indexed = useMemo(() => vehicles.map(indexVehicle), [vehicles])

  const { rows, totalMatched, capped } = useMemo(() => {
    const qRaw = deferredQuery.trim()
    const q = foldSearch(qRaw)
    const qPlate = compactPlate(qRaw)
    const matched: { v: Vehicle; score: number }[] = []
    for (const item of indexed) {
      if (filter !== 'all' && item.v.status !== filter) continue
      if (!q) {
        matched.push({ v: item.v, score: 0 })
        continue
      }
      const score = matchScore(item, q, qPlate)
      if (score >= 0) matched.push({ v: item.v, score })
    }
    if (q) matched.sort((a, b) => a.score - b.score)
    const totalMatched = matched.length
    const capped = totalMatched > LIST_CAP
    const rows = (capped ? matched.slice(0, LIST_CAP) : matched).map((x) => x.v)
    return { rows, totalMatched, capped }
  }, [indexed, deferredQuery, filter])

  return (
    <View className="flex-1">
      <View className="bg-background px-5 pb-3 pt-3">
        <View className="flex-row items-center gap-2 rounded-2xl border border-border bg-card px-4">
          <Search size={20} color={colors.mutedForeground} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder={t('vehicles.searchPlaceholder')}
            placeholderTextColor={withAlpha(colors.mutedForeground, 0.6)}
            className="h-14 flex-1 text-base font-medium text-foreground"
            autoCorrect={false}
            autoCapitalize="none"
            spellCheck={false}
          />
        </View>

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          className="mt-3"
          contentContainerStyle={{ gap: 8, paddingBottom: 4 }}
          keyboardShouldPersistTaps="handled"
        >
          {vehicleFilters().map((f) => (
            <Pressable
              key={f.key}
              onPress={() => setFilter(f.key)}
              className={cn(
                'rounded-full px-4 py-2',
                filter === f.key ? 'bg-primary' : 'bg-secondary',
              )}
            >
              <Text
                className={cn(
                  'text-sm font-semibold',
                  filter === f.key
                    ? 'text-primary-foreground'
                    : 'text-secondary-foreground',
                )}
              >
                {f.label}
              </Text>
            </Pressable>
          ))}
        </ScrollView>
      </View>

      <FlatList
        className="flex-1"
        data={rows}
        extraData={deferredQuery}
        keyExtractor={(v) => v.workOrderId || v.id}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        showsVerticalScrollIndicator={false}
        initialNumToRender={12}
        maxToRenderPerBatch={12}
        windowSize={7}
        removeClippedSubviews={Platform.OS !== 'web'}
        contentContainerStyle={{
          paddingHorizontal: 20,
          paddingTop: 8,
          paddingBottom: 24,
          flexGrow: 1,
        }}
        ItemSeparatorComponent={() => <View style={{ height: 12 }} />}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={async () => {
              if (!onRefresh) return
              setRefreshing(true)
              try {
                await onRefresh()
              } finally {
                setRefreshing(false)
              }
            }}
          />
        }
        ListEmptyComponent={
          <View className="mt-16 items-center">
            <View className="h-16 w-16 items-center justify-center rounded-2xl bg-secondary">
              <CarFront size={32} color={colors.mutedForeground} />
            </View>
            <Text className="mt-4 text-base font-bold text-foreground">{t('vehicles.empty')}</Text>
            <Pressable
              onPress={onNewVehicle}
              className="mt-5 flex-row items-center gap-2 rounded-xl bg-accent px-5 py-3"
            >
              <Plus size={20} color={colors.accentForeground} />
              <Text className="text-sm font-bold text-accent-foreground">{t('vehicles.newVehicle')}</Text>
            </Pressable>
          </View>
        }
        ListHeaderComponent={
          totalMatched > 0 ? (
            <Text className="mb-3 text-xs font-semibold text-muted-foreground">
              {capped
                ? `İlk ${rows.length} sonuç · ${totalMatched} eşleşme — daha net yazın`
                : `${totalMatched} araç`}
            </Text>
          ) : null
        }
        ListFooterComponent={
          capped ? (
            <Text className="mt-4 text-center text-xs text-muted-foreground">
              Daha fazla sonuç için plaka veya müşteri adını netleştirin.
            </Text>
          ) : null
        }
        renderItem={({ item }) => (
          <VehicleCard vehicle={item} onPress={() => onOpenVehicle(item.id)} />
        )}
      />
    </View>
  )
}

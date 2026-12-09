import { useEffect, useMemo, useState } from 'react'
import { Alert, Pressable, RefreshControl, ScrollView, Text, TextInput, View } from 'react-native'
import { KeyboardAwareScrollView } from '@/components/keyboard-aware-scroll'
import { ArrowLeft, Pencil, Plus, Search, Trash2, Wrench } from 'lucide-react-native'
import { cn } from '@/lib/utils'
import {
  SERVICE_CATEGORY_LABELS,
  type ServiceCatalogCategory,
  type ServiceCatalogItem,
  type ServiceCategory,
} from '@/lib/service-catalog'
import { TextField, SelectField } from '@/components/form-field'
import { formatCurrency } from '@/lib/format'
import { colors, withAlpha } from '@/lib/theme'
import { cardShadow } from '@/components/vehicle-card'
import { t } from '@/i18n'

type Filter = 'all' | string

export type ServiceCatalogInput = {
  name: string
  category: ServiceCatalogCategory
  price: number
}

function categoryLabel(code: string, categories: ServiceCategory[]): string {
  return categories.find((c) => c.code === code)?.label ?? SERVICE_CATEGORY_LABELS[code] ?? code
}

export function ServiceCatalogManage({
  items,
  categories = [],
  onAdd,
  onUpdate,
  onDelete,
  onAddCategory,
  onRefresh,
  onEditingChange,
}: {
  items: ServiceCatalogItem[]
  categories?: ServiceCategory[]
  onAdd: (data: ServiceCatalogInput) => void | Promise<void>
  onUpdate: (id: string, data: ServiceCatalogInput) => void | Promise<void>
  onDelete: (id: string) => void | Promise<void>
  onAddCategory?: (label: string) => Promise<ServiceCategory>
  onRefresh?: () => Promise<void>
  onEditingChange?: (editing: boolean) => void
}) {
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<Filter>('all')
  const [editing, setEditing] = useState<ServiceCatalogItem | 'new' | null>(null)
  const [addingCategory, setAddingCategory] = useState(false)

  useEffect(() => {
    onEditingChange?.(editing != null || addingCategory)
  }, [editing, addingCategory, onEditingChange])
  const [refreshing, setRefreshing] = useState(false)
  const [deletingId, setDeletingId] = useState<string | null>(null)

  const categoryOptions = (categories.length > 0
    ? categories
    : (Object.keys(SERVICE_CATEGORY_LABELS) as string[]).map((code) => ({
        code,
        label: SERVICE_CATEGORY_LABELS[code],
      }))
  ).map((c) => ({ value: c.code, label: c.label }))

  const filters: { key: Filter; label: string }[] = [
    { key: 'all', label: t('common.all') },
    ...categoryOptions.map((o) => ({ key: o.value, label: o.label })),
  ]

  const filtered = useMemo(() => {
    const q = query.trim().toLocaleLowerCase('tr')
    return items.filter((s) => {
      const matchCat = filter === 'all' || s.category === filter
      const matchQuery = !q || s.name.toLocaleLowerCase('tr').includes(q)
      return matchCat && matchQuery
    })
  }, [items, query, filter])

  function confirmDelete(s: ServiceCatalogItem) {
    if (!s.id) return
    Alert.alert(
      t('serviceCatalog.removeTitle'),
      t('serviceCatalog.removeBody', { name: s.name }),
      [
        { text: t('common.cancel'), style: 'cancel' },
        {
          text: t('common.remove'),
          style: 'destructive',
          onPress: async () => {
            setDeletingId(s.id!)
            try {
              await onDelete(s.id!)
            } finally {
              setDeletingId(null)
            }
          },
        },
      ],
    )
  }

  if (addingCategory && onAddCategory) {
    return (
      <CategoryForm
        onCancel={() => setAddingCategory(false)}
        onSave={async (label) => {
          await onAddCategory(label)
          setAddingCategory(false)
        }}
      />
    )
  }

  if (editing) {
    return (
      <ServiceForm
        initial={editing === 'new' ? null : editing}
        categories={categoryOptions}
        onAddCategory={onAddCategory}
        onCancel={() => setEditing(null)}
        onSave={async (data) => {
          if (editing === 'new') await onAdd(data)
          else if (editing.id) await onUpdate(editing.id, data)
          setEditing(null)
        }}
      />
    )
  }

  return (
    <View className="flex-1">
      <View className="bg-background px-5 pb-3">
        <Text className="text-sm text-muted-foreground">
          {t('serviceCatalog.countHint', { n: items.length })}
        </Text>

        <View className="mt-3 flex-row items-center gap-2 rounded-2xl border border-border bg-card px-4">
          <Search size={20} color={colors.mutedForeground} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder={t('serviceCatalog.searchPh')}
            placeholderTextColor={withAlpha(colors.mutedForeground, 0.6)}
            className="h-14 flex-1 text-base font-medium text-foreground"
          />
        </View>

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          className="mt-3"
          contentContainerStyle={{ gap: 8, paddingBottom: 4 }}
        >
          {filters.map((f) => (
            <Pressable
              key={f.key}
              onPress={() => setFilter(f.key)}
              className={cn('rounded-full px-4 py-2', filter === f.key ? 'bg-primary' : 'bg-secondary')}
            >
              <Text
                className={cn(
                  'text-sm font-semibold',
                  filter === f.key ? 'text-primary-foreground' : 'text-secondary-foreground',
                )}
              >
                {f.label}
              </Text>
            </Pressable>
          ))}
        </ScrollView>

        <View className="mt-3 flex-row gap-2">
          <Pressable
            onPress={() => setEditing('new')}
            className="h-14 flex-1 flex-row items-center justify-center gap-2 rounded-2xl bg-accent active:opacity-95"
            style={accentShadow}
          >
            <Plus size={22} color={colors.accentForeground} strokeWidth={2.4} />
            <Text className="text-sm font-bold text-accent-foreground">{t('serviceCatalog.addService')}</Text>
          </Pressable>
          {onAddCategory ? (
            <Pressable
              onPress={() => setAddingCategory(true)}
              className="h-14 flex-1 flex-row items-center justify-center gap-2 rounded-2xl bg-secondary active:opacity-95"
            >
              <Plus size={20} color={colors.secondaryForeground} strokeWidth={2.4} />
              <Text className="text-sm font-bold text-secondary-foreground">{t('serviceCatalog.addCategory')}</Text>
            </Pressable>
          ) : null}
        </View>
      </View>

      <ScrollView
        className="flex-1"
        contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 8, paddingBottom: 24 }}
        showsVerticalScrollIndicator={false}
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
      >
        {filtered.length === 0 ? (
          <View className="mt-16 items-center">
            <View className="h-16 w-16 items-center justify-center rounded-2xl bg-secondary">
              <Wrench size={32} color={colors.mutedForeground} />
            </View>
            <Text className="mt-4 text-base font-bold text-foreground">{t('serviceCatalog.notFound')}</Text>
            <Text className="mt-1 text-center text-sm text-muted-foreground">{t('serviceCatalog.notFoundHint')}</Text>
          </View>
        ) : (
          <View className="flex flex-col gap-3">
            {filtered.map((s, i) => (
              <View
                key={s.id ?? `${s.name}-${i}`}
                className="flex-row items-center gap-4 rounded-2xl border border-border bg-card p-4"
                style={cardShadow}
              >
                <View className="min-w-0 flex-1">
                  <View className="rounded-lg bg-secondary px-2 py-0.5 self-start">
                    <Text className="text-xs font-bold text-secondary-foreground">
                      {categoryLabel(s.category, categories)}
                    </Text>
                  </View>
                  <Text className="mt-1 text-base font-bold text-foreground" numberOfLines={2}>
                    {s.name}
                  </Text>
                  <Text className="mt-1 text-base font-extrabold text-primary">
                    {formatCurrency(s.price)}
                  </Text>
                </View>
                <View className="flex-row items-center gap-2">
                  <Pressable
                    onPress={() => setEditing(s)}
                    className="h-11 w-11 items-center justify-center rounded-xl bg-secondary"
                  >
                    <Pencil size={20} color={colors.secondaryForeground} />
                  </Pressable>
                  {s.id ? (
                    <Pressable
                      onPress={() => confirmDelete(s)}
                      disabled={deletingId === s.id}
                      className={cn(
                        'h-11 w-11 items-center justify-center rounded-xl bg-destructive/10',
                        deletingId === s.id && 'opacity-50',
                      )}
                    >
                      <Trash2 size={20} color={colors.destructive} />
                    </Pressable>
                  ) : null}
                </View>
              </View>
            ))}
          </View>
        )}
      </ScrollView>
    </View>
  )
}

function ServiceForm({
  initial,
  categories,
  onAddCategory,
  onCancel,
  onSave,
}: {
  initial: ServiceCatalogItem | null
  categories: { value: string; label: string }[]
  onAddCategory?: (label: string) => Promise<ServiceCategory>
  onCancel: () => void
  onSave: (data: ServiceCatalogInput) => void | Promise<void>
}) {
  const [name, setName] = useState(initial?.name ?? '')
  const [category, setCategory] = useState<ServiceCatalogCategory>(
    initial?.category ?? categories[0]?.value ?? 'periyodik',
  )
  const [price, setPrice] = useState(initial ? String(initial.price) : '')
  const [newCat, setNewCat] = useState('')
  const [addingCat, setAddingCat] = useState(false)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  async function saveNewCategory() {
    if (!onAddCategory) return
    const label = newCat.trim()
    if (label.length < 2) {
      setError(t('serviceCatalog.catMin2'))
      return
    }
    setSaving(true)
    setError('')
    try {
      const created = await onAddCategory(label)
      setCategory(created.code)
      setNewCat('')
      setAddingCat(false)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Kategori eklenemedi.')
    } finally {
      setSaving(false)
    }
  }

  async function handleSave() {
    if (name.trim().length < 2) {
      setError(t('serviceCatalog.needName'))
      return
    }
    const priceNum = Number(price.replace(',', '.'))
    if (Number.isNaN(priceNum) || priceNum < 0) {
      setError(t('serviceCatalog.needPrice'))
      return
    }
    setSaving(true)
    setError('')
    try {
      await onSave({ name: name.trim(), category, price: priceNum })
    } catch (e) {
      setError(e instanceof Error ? e.message : t('serviceCatalog.saveFailed'))
    } finally {
      setSaving(false)
    }
  }

  return (
    <View className="flex-1">
      <View className="flex-row items-center gap-3 bg-background px-5 pb-3 pt-3">
        <Pressable
          onPress={onCancel}
          className="h-11 w-11 items-center justify-center rounded-xl bg-secondary"
        >
          <ArrowLeft size={20} color={colors.secondaryForeground} />
        </Pressable>
        <Text className="text-xl font-extrabold tracking-tight text-foreground">
          {initial ? t('serviceCatalog.editService') : t('serviceCatalog.newService')}
        </Text>
      </View>

      <KeyboardAwareScrollView
        className="flex-1"
        contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 8 }}
        basePaddingBottom={48}
        showsVerticalScrollIndicator={false}
      >
        <View className="flex flex-col gap-4">
          <TextField label={t('serviceCatalog.serviceName')} value={name} onChange={setName} placeholder={t('serviceCatalog.serviceNamePh')} />
          <SelectField
            label="Kategori"
            value={category}
            onChange={(v) => setCategory(v)}
            options={categories}
          />
          {onAddCategory ? (
            addingCat ? (
              <View className="gap-2 rounded-xl border border-border bg-card p-3">
                <TextField
                  label={t('serviceCatalog.newCatName')}
                  value={newCat}
                  onChange={setNewCat}
                  placeholder={t('serviceCatalog.catPh')}
                />
                <View className="flex-row gap-2">
                  <Pressable
                    onPress={() => {
                      setAddingCat(false)
                      setNewCat('')
                    }}
                    className="h-11 flex-1 items-center justify-center rounded-xl bg-secondary"
                  >
                    <Text className="text-sm font-bold text-secondary-foreground">{t('common.cancel')}</Text>
                  </Pressable>
                  <Pressable
                    onPress={saveNewCategory}
                    disabled={saving}
                    className="h-11 flex-1 items-center justify-center rounded-xl bg-primary"
                  >
                    <Text className="text-sm font-bold text-primary-foreground">
                      {saving ? 'Ekleniyor…' : 'Kategoriyi Ekle'}
                    </Text>
                  </Pressable>
                </View>
              </View>
            ) : (
              <Pressable onPress={() => setAddingCat(true)}>
                <Text className="text-sm font-bold text-primary">+ Yeni kategori</Text>
              </Pressable>
            )
          ) : null}
          <TextField
            label={t('serviceCatalog.defaultLabor')}
            value={price}
            onChange={setPrice}
            placeholder="0"
            inputMode="numeric"
          />
          <Text className="text-xs text-muted-foreground">
            {t('serviceCatalog.laborHint')}
          </Text>

          {error !== '' && (
            <View className="rounded-xl bg-destructive/10 px-4 py-3">
              <Text className="text-sm font-semibold text-destructive">{error}</Text>
            </View>
          )}

          <Pressable
            onPress={handleSave}
            disabled={saving}
            className={cn(
              'mt-1 h-14 items-center justify-center rounded-xl bg-primary active:opacity-95',
              saving && 'opacity-70',
            )}
            style={primaryShadow}
          >
            <Text className="text-base font-extrabold text-primary-foreground">
              {saving ? t('common.saving') : initial ? t('settings.saveChanges') : t('serviceCatalog.saveService')}
            </Text>
          </Pressable>
        </View>
      </KeyboardAwareScrollView>
    </View>
  )
}

function CategoryForm({
  onCancel,
  onSave,
}: {
  onCancel: () => void
  onSave: (label: string) => void | Promise<void>
}) {
  const [label, setLabel] = useState('')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  async function handleSave() {
    if (label.trim().length < 2) {
      setError(t('serviceCatalog.catMin2'))
      return
    }
    setSaving(true)
    setError('')
    try {
      await onSave(label.trim())
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Kategori eklenemedi.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <View className="flex-1">
      <View className="flex-row items-center gap-3 bg-background px-5 pb-3 pt-3">
        <Pressable
          onPress={onCancel}
          className="h-11 w-11 items-center justify-center rounded-xl bg-secondary"
        >
          <ArrowLeft size={20} color={colors.secondaryForeground} />
        </Pressable>
        <Text className="text-xl font-extrabold tracking-tight text-foreground">Yeni Kategori</Text>
      </View>
      <KeyboardAwareScrollView
        className="flex-1"
        contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 8 }}
        basePaddingBottom={48}
        showsVerticalScrollIndicator={false}
      >
        <View className="flex flex-col gap-4">
          <TextField
            label={t('serviceCatalog.catName')}
            value={label}
            onChange={setLabel}
            placeholder={t('serviceCatalog.catPh')}
          />
          <Text className="text-xs text-muted-foreground">
            {t('serviceCatalog.catPrivateHint')}
          </Text>
          {error !== '' && (
            <View className="rounded-xl bg-destructive/10 px-4 py-3">
              <Text className="text-sm font-semibold text-destructive">{error}</Text>
            </View>
          )}
          <Pressable
            onPress={handleSave}
            disabled={saving}
            className={cn(
              'mt-1 h-14 items-center justify-center rounded-xl bg-primary active:opacity-95',
              saving && 'opacity-70',
            )}
            style={primaryShadow}
          >
            <Text className="text-base font-extrabold text-primary-foreground">
              {saving ? 'Kaydediliyor…' : 'Kategoriyi Kaydet'}
            </Text>
          </Pressable>
        </View>
      </KeyboardAwareScrollView>
    </View>
  )
}

const accentShadow = {
  shadowColor: '#e07d33',
  shadowOffset: { width: 0, height: 6 },
  shadowOpacity: 0.28,
  shadowRadius: 12,
  elevation: 5,
}

const primaryShadow = {
  shadowColor: '#2f4a86',
  shadowOffset: { width: 0, height: 6 },
  shadowOpacity: 0.28,
  shadowRadius: 12,
  elevation: 5,
}

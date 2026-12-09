import { useState } from 'react'
import { Platform, Pressable, Text, View } from 'react-native'
import DateTimePicker from '@react-native-community/datetimepicker'
import { Calendar, Clock } from 'lucide-react-native'
import { colors } from '@/lib/theme'
import { t } from '@/i18n'

function pad2(n: number): string {
  return String(n).padStart(2, '0')
}

function trParts(ms = Date.now()) {
  const d = new Date(ms + 3 * 60 * 60 * 1000)
  return {
    y: d.getUTCFullYear(),
    m: pad2(d.getUTCMonth() + 1),
    day: pad2(d.getUTCDate()),
    h: pad2(d.getUTCHours()),
    min: pad2(d.getUTCMinutes()),
  }
}

/** Türkiye takvim günü YYYY-MM-DD (UTC+3). */
export function turkeyTodayIso(): string {
  const p = trParts()
  return `${p.y}-${p.m}-${p.day}`
}

/** Türkiye anlık tarih-saat YYYY-MM-DDTHH:mm (UTC+3). */
export function turkeyNowIso(): string {
  const p = trParts()
  return `${p.y}-${p.m}-${p.day}T${p.h}:${p.min}`
}

export function normalizeArrivalValue(value: string): string {
  const v = (value || '').trim()
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(v)) return v.slice(0, 16)
  if (/^\d{4}-\d{2}-\d{2}$/.test(v)) return `${v}T${turkeyNowIso().slice(11)}`
  return turkeyNowIso()
}

function partsOf(value: string): { date: string; time: string } {
  const n = normalizeArrivalValue(value)
  return { date: n.slice(0, 10), time: n.slice(11, 16) }
}

/** API UTC ISO → TR yerel YYYY-MM-DDTHH:mm. */
export function arrivalFromApi(iso?: string | null): string {
  if (!iso) return turkeyNowIso()
  const raw = iso.trim()
  const hasTz = /Z$|[+-]\d{2}:?\d{2}$/.test(raw)
  const parsed = new Date(
    hasTz ? raw : raw.includes('T') ? `${raw}Z` : `${raw}T00:00:00Z`,
  )
  if (Number.isNaN(parsed.getTime())) return turkeyNowIso()
  const p = trParts(parsed.getTime())
  return `${p.y}-${p.m}-${p.day}T${p.h}:${p.min}`
}

/**
 * Değişmeyen alan → undefined (API UtcNow / mevcut kayıt).
 * Yalnız tarih değiştiyse saati kayıt anındaki TR saatiyle doldurur.
 */
export function openedAtIfChanged(value: string, initial: string): string | undefined {
  const v = partsOf(value)
  const i = partsOf(initial)
  if (v.date === i.date && v.time === i.time) return undefined
  if (v.time === i.time) {
    return `${v.date}T${turkeyNowIso().slice(11)}:00`
  }
  return `${v.date}T${v.time}:00`
}

function parseIsoLocal(iso: string): Date {
  const { date, time } = partsOf(iso)
  const [y, m, d] = date.split('-').map(Number)
  const [hh, mm] = time.split(':').map(Number)
  return new Date(y, (m || 1) - 1, d || 1, hh || 0, mm || 0)
}

function toIsoLocal(date: Date): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}T${pad2(date.getHours())}:${pad2(date.getMinutes())}`
}

function clampToNow(iso: string): string {
  const max = turkeyNowIso()
  return iso > max ? max : iso
}

function formatTr(iso: string): string {
  const { date, time } = partsOf(iso)
  const [y, m, d] = date.split('-')
  if (!y || !m || !d) return iso
  return `${d}.${m}.${y} ${time}`
}

/** Yeni araç / yeni ziyaret / araç bilgileri için geliş tarihi+saat seçici. */
export function ArrivalDateField({
  value,
  onChange,
  label = t('common.arrivalDate'),
  hint = t('common.arrivalDateHint'),
}: {
  value: string
  onChange: (iso: string) => void
  label?: string
  hint?: string
}) {
  const [step, setStep] = useState<'date' | 'time' | null>(null)
  const display = normalizeArrivalValue(value)
  const max = turkeyNowIso()

  function commit(next: string) {
    onChange(clampToNow(normalizeArrivalValue(next)))
  }

  return (
    <View>
      <Text className="mb-1.5 text-xs font-bold uppercase tracking-wide text-muted-foreground">
        {label}
      </Text>
      {Platform.OS === 'web' ? (
        <View className="h-12 flex-row items-center gap-2 rounded-xl border border-border bg-card px-3">
          <Calendar size={16} color={colors.mutedForeground} />
          <input
            type="datetime-local"
            value={display}
            max={max}
            onChange={(e) => {
              const next = e.target.value
              if (next) commit(next)
            }}
            style={{
              border: 'none',
              background: 'transparent',
              flex: 1,
              fontWeight: 700,
              fontSize: 15,
              color: colors.foreground,
              outline: 'none',
            }}
          />
          <Clock size={16} color={colors.mutedForeground} />
        </View>
      ) : (
        <>
          <Pressable
            onPress={() => setStep('date')}
            className="h-12 flex-row items-center gap-2 rounded-xl border border-border bg-card px-3 active:bg-muted"
          >
            <Calendar size={16} color={colors.mutedForeground} />
            <Text className="flex-1 text-[15px] font-bold text-foreground">{formatTr(display)}</Text>
            <Clock size={16} color={colors.mutedForeground} />
          </Pressable>
          {step === 'date' ? (
            <DateTimePicker
              value={parseIsoLocal(display)}
              mode="date"
              maximumDate={parseIsoLocal(max)}
              display={Platform.OS === 'ios' ? 'spinner' : 'default'}
              onChange={(event, date) => {
                if (Platform.OS === 'android') {
                  if (event.type === 'dismissed' || !date) {
                    setStep(null)
                    return
                  }
                  const { time } = partsOf(display)
                  commit(`${toIsoLocal(date).slice(0, 10)}T${time}`)
                  setStep('time')
                  return
                }
                if (event.type === 'dismissed' || !date) {
                  setStep(null)
                  return
                }
                const { time } = partsOf(display)
                commit(`${toIsoLocal(date).slice(0, 10)}T${time}`)
                setStep('time')
              }}
            />
          ) : null}
          {step === 'time' ? (
            <DateTimePicker
              value={parseIsoLocal(display)}
              mode="time"
              is24Hour
              display={Platform.OS === 'ios' ? 'spinner' : 'default'}
              onChange={(event, date) => {
                if (Platform.OS === 'android') {
                  setStep(null)
                  if (event.type === 'dismissed' || !date) return
                  const { date: day } = partsOf(display)
                  commit(`${day}T${toIsoLocal(date).slice(11)}`)
                  return
                }
                if (event.type === 'dismissed' || !date) {
                  setStep(null)
                  return
                }
                const { date: day } = partsOf(display)
                commit(`${day}T${toIsoLocal(date).slice(11)}`)
                setStep(null)
              }}
            />
          ) : null}
        </>
      )}
      {hint ? (
        <Text className="mt-1 text-[11px] text-muted-foreground">{hint}</Text>
      ) : null}
    </View>
  )
}

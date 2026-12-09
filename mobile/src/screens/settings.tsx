import { useEffect, useState, type ReactNode } from 'react'
import { ActivityIndicator, Alert, Pressable, ScrollView, Text, View } from 'react-native'
import { KeyboardAwareScrollView } from '@/components/keyboard-aware-scroll'
import { KeyRound, Pencil, Shield, UserPlus, Users } from 'lucide-react-native'
import { cn } from '@/lib/utils'
import { colors } from '@/lib/theme'
import { cardShadow } from '@/components/vehicle-card'
import { SelectField, TextField } from '@/components/form-field'
import {
  changeOwnPassword,
  createShopUser,
  deleteShopUser,
  getAccountProfile,
  getRememberedLogin,
  getShopUsers,
  persistUserRole,
  resetShopUserPassword,
  saveRememberedLogin,
  setShopUserActive,
  updateAccountProfile,
  updateShopUser,
  type AccountProfile,
  type CurrentUser,
  type ShopUser,
  type ShopUsersReport,
} from '@/lib/api'
import { roleLabel, t } from '@/i18n'

function roleOptions() {
  return (['admin', 'usta', 'personel'] as const).map((value) => ({
    value,
    label: roleLabel(value),
  }))
}

type UserFormState = {
  fullName: string
  phone: string
  username: string
  role: string
  title: string
  password: string
}

const emptyUserForm = (): UserFormState => ({
  fullName: '',
  phone: '',
  username: '',
  role: 'personel',
  title: '',
  password: '',
})

function isShopAdminRole(role?: string | null) {
  return (role ?? '').trim().toLowerCase() === 'admin'
}

export function Settings({
  currentUser,
  onProfileNameChange,
  onRoleChange,
  onUsersChanged,
}: {
  currentUser: CurrentUser | null
  onProfileNameChange?: (name: string) => void
  onRoleChange?: (role: string) => void
  onUsersChanged?: () => void
}) {
  const [profile, setProfile] = useState<AccountProfile | null>(null)
  const isAdmin = isShopAdminRole(profile?.role ?? currentUser?.role)
  const [usersReport, setUsersReport] = useState<ShopUsersReport | null>(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [username, setUsername] = useState('')

  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [newPassword2, setNewPassword2] = useState('')

  const [userFormFor, setUserFormFor] = useState<ShopUser | 'new' | null>(null)
  const [userForm, setUserForm] = useState<UserFormState>(emptyUserForm())
  const [resetFor, setResetFor] = useState<ShopUser | null>(null)
  const [resetPassword, setResetPassword] = useState('')
  const [resetPassword2, setResetPassword2] = useState('')

  async function load() {
    setLoading(true)
    setError('')
    try {
      const me = await getAccountProfile()
      setProfile(me)
      setName(me.fullName)
      setPhone(me.phone)
      setUsername(me.username ?? '')
      await persistUserRole(me.role)
      onRoleChange?.(me.role)
      if (isShopAdminRole(me.role)) {
        setUsersReport(await getShopUsers())
      } else {
        setUsersReport(null)
        setUserFormFor(null)
        setResetFor(null)
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : t('settings.loadFailed'))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void load()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAdmin])

  async function saveProfile() {
    setSaving(true)
    setError('')
    try {
      const next = await updateAccountProfile({
        fullName: name.trim(),
        phone: phone.trim(),
        username: username.trim() || null,
      })
      setProfile(next)
      onProfileNameChange?.(next.fullName)
      Alert.alert(t('alerts.saved'), t('settings.profileSaved'))
    } catch (e) {
      setError(e instanceof Error ? e.message : t('settings.saveFailed'))
    } finally {
      setSaving(false)
    }
  }

  async function savePassword() {
    if (newPassword.trim().length < 4) {
      setError(t('settings.pwdMin4'))
      return
    }
    if (newPassword !== newPassword2) {
      setError(t('settings.pwdMismatch'))
      return
    }
    setSaving(true)
    setError('')
    try {
      await changeOwnPassword(currentPassword, newPassword.trim())
      const remembered = await getRememberedLogin()
      if (remembered) {
        await saveRememberedLogin({ ...remembered, password: newPassword.trim() })
      }
      setCurrentPassword('')
      setNewPassword('')
      setNewPassword2('')
      Alert.alert(t('settings.passwordChanged'), t('settings.passwordChangedBody'))
    } catch (e) {
      setError(e instanceof Error ? e.message : t('settings.passwordFailed'))
    } finally {
      setSaving(false)
    }
  }

  function openNewUser() {
    if (!isAdmin) return
    const max = usersReport?.maxUsers
    const active = usersReport?.activeCount ?? 0
    if (max != null && active >= max) {
      Alert.alert(t('settings.userLimit'), t('settings.userLimitBody', { active, max }))
      return
    }
    setUserForm(emptyUserForm())
    setUserFormFor('new')
    setError('')
  }

  function openEditUser(u: ShopUser) {
    if (!isAdmin) return
    setUserForm({
      fullName: u.fullName,
      phone: u.phone,
      username: u.username ?? '',
      role: u.role,
      title: u.title ?? '',
      password: '',
    })
    setUserFormFor(u)
    setError('')
  }

  async function saveUserForm() {
    if (!isAdmin) return
    if (userForm.fullName.trim().length < 2) {
      setError(t('settings.needFullName'))
      return
    }
    if (userForm.phone.trim().length < 7) {
      setError(t('settings.needPhone'))
      return
    }
    if (userFormFor === 'new' && userForm.password.trim().length < 4) {
      setError(t('settings.pwdMin4New'))
      return
    }
    setSaving(true)
    setError('')
    try {
      if (userFormFor === 'new') {
        await createShopUser({
          fullName: userForm.fullName.trim(),
          phone: userForm.phone.trim(),
          password: userForm.password.trim(),
          role: userForm.role,
          title: userForm.title.trim() || undefined,
          username: userForm.username.trim() || undefined,
        })
      } else if (userFormFor) {
        await updateShopUser(userFormFor.userId, {
          fullName: userForm.fullName.trim(),
          phone: userForm.phone.trim(),
          role: userForm.role,
          title: userForm.title.trim() || undefined,
          username: userForm.username.trim() || undefined,
        })
      }
      setUserFormFor(null)
      setUsersReport(await getShopUsers())
      onUsersChanged?.()
    } catch (e) {
      setError(e instanceof Error ? e.message : t('settings.userSaveFailed'))
    } finally {
      setSaving(false)
    }
  }

  async function saveResetPassword() {
    if (!isAdmin || !resetFor) return
    if (resetPassword.trim().length < 4) {
      setError(t('settings.pwdMin4New'))
      return
    }
    if (resetPassword !== resetPassword2) {
      setError(t('settings.pwdMismatchNew'))
      return
    }
    setSaving(true)
    setError('')
    try {
      await resetShopUserPassword(resetFor.userId, resetPassword.trim())
      setResetFor(null)
      setResetPassword('')
      setResetPassword2('')
      Alert.alert(t('settings.passwordAssigned'), t('settings.passwordAssignedBody', { name: resetFor.fullName }))
    } catch (e) {
      setError(e instanceof Error ? e.message : t('settings.assignFailed'))
    } finally {
      setSaving(false)
    }
  }

  function confirmDeleteUser(u: ShopUser) {
    if (!isAdmin) return
    if (u.userId === currentUser?.id) {
      Alert.alert(t('settings.cannotDeleteSelf'), t('settings.cannotDeleteSelfBody'))
      return
    }
    if (u.isOwner) {
      Alert.alert(t('settings.cannotDeleteSelf'), t('settings.cannotDeleteOwner'))
      return
    }
    Alert.alert(
      t('settings.deleteUserTitle'),
      t('settings.deleteUserBody', { name: u.fullName }),
      [
        { text: t('common.cancel'), style: 'cancel' },
        {
          text: t('common.delete'),
          style: 'destructive',
          onPress: async () => {
            try {
              await deleteShopUser(u.userId)
              setUsersReport(await getShopUsers())
              onUsersChanged?.()
            } catch (e) {
              Alert.alert(t('alerts.errorTitle'), e instanceof Error ? e.message : t('settings.deleteUserFailed'))
            }
          },
        },
      ],
    )
  }

  function toggleActive(u: ShopUser) {
    if (!isAdmin) return
    const next = !u.isActive
    Alert.alert(
      next ? t('settings.enableUser') : t('settings.disableUser'),
      next
        ? t('settings.enableUserBody', { name: u.fullName })
        : t('settings.disableUserBody', { name: u.fullName }),
      [
        { text: t('common.cancel'), style: 'cancel' },
        {
          text: next ? t('settings.activate') : t('settings.deactivate'),
          style: next ? 'default' : 'destructive',
          onPress: async () => {
            try {
              await setShopUserActive(u.userId, next)
              setUsersReport(await getShopUsers())
              onUsersChanged?.()
            } catch (e) {
              Alert.alert(t('alerts.errorTitle'), e instanceof Error ? e.message : t('alerts.operationFailed'))
            }
          },
        },
      ],
    )
  }

  if (loading) {
    return (
      <View className="flex-1 items-center justify-center">
        <ActivityIndicator color={colors.primary} />
      </View>
    )
  }

  if (isAdmin && userFormFor) {
    const creating = userFormFor === 'new'
    return (
      <FormScreen
        title={creating ? t('settings.createUser') : t('settings.editUser')}
        error={error}
        saving={saving}
        saveLabel={creating ? t('settings.saveUser') : t('settings.saveChanges')}
        onCancel={() => {
          setUserFormFor(null)
          setError('')
        }}
        onSave={() => void saveUserForm()}
      >
        <TextField
          label={t('common.name')}
          value={userForm.fullName}
          onChange={(v) => setUserForm((s) => ({ ...s, fullName: v }))}
          placeholder={t('settings.namePh')}
        />
        <TextField
          label={t('common.phone')}
          value={userForm.phone}
          onChange={(v) => setUserForm((s) => ({ ...s, phone: v }))}
          placeholder={t('settings.phonePh')}
          inputMode="tel"
        />
        <TextField
          label={t('settings.usernameField')}
          value={userForm.username}
          onChange={(v) => setUserForm((s) => ({ ...s, username: v }))}
          placeholder={t('settings.usernamePh')}
        />
        <SelectField
          label={t('settings.roleLabel')}
          value={userForm.role}
          onChange={(v) => setUserForm((s) => ({ ...s, role: v }))}
          options={roleOptions()}
        />
        <TextField
          label={t('settings.titleField')}
          value={userForm.title}
          onChange={(v) => setUserForm((s) => ({ ...s, title: v }))}
          placeholder={t('settings.titlePh')}
        />
        {creating ? (
          <TextField
            label={t('settings.passwordField')}
            value={userForm.password}
            onChange={(v) => setUserForm((s) => ({ ...s, password: v }))}
            placeholder={t('settings.pwdMinPh')}
            secureTextEntry
          />
        ) : null}
      </FormScreen>
    )
  }

  if (isAdmin && resetFor) {
    return (
      <FormScreen
        title={t('settings.assignPassword')}
        error={error}
        saving={saving}
        saveLabel={t('settings.saveNewPassword')}
        onCancel={() => {
          setResetFor(null)
          setResetPassword('')
          setResetPassword2('')
          setError('')
        }}
        onSave={() => void saveResetPassword()}
      >
        <Text className="text-sm text-muted-foreground">{resetFor.fullName}</Text>
        <TextField
          label={t('settings.newPassword')}
          value={resetPassword}
          onChange={setResetPassword}
          placeholder={t('settings.pwdMinPh')}
          secureTextEntry
        />
        <TextField
          label={t('settings.newPasswordRepeat')}
          value={resetPassword2}
          onChange={setResetPassword2}
          placeholder={t('settings.repeatPh')}
          secureTextEntry
        />
      </FormScreen>
    )
  }

  const maxUsers = usersReport?.maxUsers
  const activeCount = usersReport?.activeCount ?? 0
  const limitFull = maxUsers != null && activeCount >= maxUsers

  return (
    <ScrollView className="flex-1" contentContainerClassName="px-5 pb-10 pt-3">
      {error ? (
        <View className="mb-3 rounded-xl bg-destructive/10 px-4 py-3">
          <Text className="text-sm font-semibold text-destructive">{error}</Text>
        </View>
      ) : null}

      <Section title={t('settings.profileSection')} icon={Pencil}>
        <TextField label={t('common.name')} value={name} onChange={setName} placeholder={t('settings.yourName')} />
        <TextField label={t('common.phone')} value={phone} onChange={setPhone} placeholder={t('settings.phonePhShort')} inputMode="tel" />
        <TextField
          label={t('settings.usernameField').replace(` (${t('common.optional')})`, '')}
          value={username}
          onChange={setUsername}
          placeholder={t('settings.usernameOptional')}
        />
        <Text className="text-xs text-muted-foreground">
          {t('settings.roleLine', { role: roleLabel(profile?.role ?? currentUser?.role ?? '') })}
          {profile?.isOwner ? ` · ${t('settings.shopOwner')}` : ''}
        </Text>
        <SaveBtn
          label={saving ? t('common.saving') : t('settings.saveProfile')}
          disabled={saving}
          onPress={() => void saveProfile()}
        />
      </Section>

      <Section title={t('settings.passwordSection')} icon={KeyRound}>
        <TextField
          label={t('settings.currentPassword')}
          value={currentPassword}
          onChange={setCurrentPassword}
          placeholder="••••"
          secureTextEntry
        />
        <TextField
          label={t('settings.newPassword')}
          value={newPassword}
          onChange={setNewPassword}
          placeholder={t('settings.pwdMinPh')}
          secureTextEntry
        />
        <TextField
          label={t('settings.newPasswordRepeat')}
          value={newPassword2}
          onChange={setNewPassword2}
          placeholder={t('settings.repeatPh')}
          secureTextEntry
        />
        <SaveBtn
          label={saving ? t('common.saving') : t('settings.changePassword')}
          disabled={saving}
          onPress={() => void savePassword()}
        />
      </Section>

      {isAdmin ? (
        <Section title={t('settings.usersSection')} icon={Users}>
          <Text className="text-sm text-muted-foreground">
            {maxUsers == null
              ? t('settings.usersActiveUnlimited', { n: activeCount })
              : t('settings.usersActiveLimit', { n: activeCount, max: maxUsers })}
          </Text>
          {limitFull ? (
            <Text className="text-xs font-semibold text-destructive">{t('settings.limitFull')}</Text>
          ) : null}

          <Pressable
            onPress={openNewUser}
            className="h-12 flex-row items-center justify-center gap-2 rounded-xl bg-accent active:opacity-95"
          >
            <UserPlus size={18} color={colors.accentForeground} />
            <Text className="text-sm font-bold text-accent-foreground">{t('settings.addUser')}</Text>
          </Pressable>

          <View className="gap-2">
            {(usersReport?.users ?? []).map((u) => (
              <View
                key={u.userId}
                className={cn(
                  'rounded-2xl border bg-card p-4',
                  u.isActive ? 'border-border' : 'border-border opacity-70',
                )}
                style={cardShadow}
              >
                <View className="flex-row items-start justify-between gap-2">
                  <View className="min-w-0 flex-1">
                    <Text className="text-base font-bold text-foreground" numberOfLines={1}>
                      {u.fullName}
                    </Text>
                    <Text className="mt-0.5 text-xs text-muted-foreground">
                      {roleLabel(u.role)}
                      {u.title ? ` · ${u.title}` : ''}
                      {u.isOwner ? ` · ${t('settings.ownerShort')}` : ''}
                      {!u.isActive ? ` · ${t('settings.inactive')}` : ''}
                    </Text>
                    <Text className="mt-0.5 text-xs text-muted-foreground">
                      {u.phone}
                      {u.username ? ` · ${u.username}` : ''}
                    </Text>
                  </View>
                  <Shield size={16} color={u.role === 'admin' ? colors.primary : colors.mutedForeground} />
                </View>
                <View className="mt-3 flex-row flex-wrap gap-2">
                  <SmallBtn label={t('common.edit')} onPress={() => openEditUser(u)} />
                  <SmallBtn label={t('settings.assignPasswordBtn')} onPress={() => { setResetFor(u); setError('') }} />
                  {u.userId !== currentUser?.id ? (
                    <SmallBtn
                      label={u.isActive ? t('settings.deactivate') : t('settings.activate')}
                      tone={u.isActive ? 'danger' : 'default'}
                      onPress={() => toggleActive(u)}
                    />
                  ) : null}
                  {isAdmin && u.userId !== currentUser?.id && !u.isOwner ? (
                    <SmallBtn label={t('common.delete')} tone="danger" onPress={() => confirmDeleteUser(u)} />
                  ) : null}
                </View>
              </View>
            ))}
          </View>
        </Section>
      ) : null}
    </ScrollView>
  )
}

function Section({
  title,
  icon: Icon,
  children,
}: {
  title: string
  icon: typeof Users
  children: ReactNode
}) {
  return (
    <View className="mb-5 rounded-2xl border border-border bg-card p-4" style={cardShadow}>
      <View className="mb-3 flex-row items-center gap-2">
        <Icon size={16} color={colors.primary} />
        <Text className="text-sm font-extrabold text-foreground">{title}</Text>
      </View>
      <View className="gap-3">{children}</View>
    </View>
  )
}

function SaveBtn({
  label,
  onPress,
  disabled,
}: {
  label: string
  onPress: () => void
  disabled?: boolean
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      className={cn(
        'mt-1 h-12 items-center justify-center rounded-xl bg-primary active:opacity-95',
        disabled && 'opacity-70',
      )}
    >
      <Text className="text-sm font-extrabold text-primary-foreground">{label}</Text>
    </Pressable>
  )
}

function SmallBtn({
  label,
  onPress,
  tone = 'default',
}: {
  label: string
  onPress: () => void
  tone?: 'default' | 'danger'
}) {
  return (
    <Pressable
      onPress={onPress}
      className={cn(
        'h-9 rounded-lg px-3',
        tone === 'danger' ? 'bg-destructive/10' : 'bg-secondary',
      )}
    >
      <Text
        className={cn(
          'leading-9 text-xs font-bold',
          tone === 'danger' ? 'text-destructive' : 'text-secondary-foreground',
        )}
      >
        {label}
      </Text>
    </Pressable>
  )
}

function FormScreen({
  title,
  children,
  error,
  saving,
  saveLabel,
  onCancel,
  onSave,
}: {
  title: string
  children: ReactNode
  error: string
  saving: boolean
  saveLabel: string
  onCancel: () => void
  onSave: () => void
}) {
  return (
    <KeyboardAwareScrollView
      className="flex-1"
      contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 8, paddingBottom: 48 }}
    >
      <Text className="mb-4 text-xl font-extrabold text-foreground">{title}</Text>
      <View className="gap-3">{children}</View>
      {error ? (
        <View className="mt-3 rounded-xl bg-destructive/10 px-4 py-3">
          <Text className="text-sm font-semibold text-destructive">{error}</Text>
        </View>
      ) : null}
      <View className="mt-4 flex-row gap-2">
        <Pressable
          onPress={onCancel}
          className="h-12 flex-1 items-center justify-center rounded-xl bg-secondary"
        >
          <Text className="text-sm font-bold text-secondary-foreground">{t('common.cancel')}</Text>
        </Pressable>
        <Pressable
          onPress={onSave}
          disabled={saving}
          className={cn(
            'h-12 flex-1 items-center justify-center rounded-xl bg-primary',
            saving && 'opacity-70',
          )}
        >
          <Text className="text-sm font-extrabold text-primary-foreground">
            {saving ? t('common.saving') : saveLabel}
          </Text>
        </Pressable>
      </View>
    </KeyboardAwareScrollView>
  )
}

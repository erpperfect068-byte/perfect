<script setup lang="ts">
import type { ProfileWithRoles, Role } from '~/types/auth'

const client = useSupabaseClient()
const auth = useAuthStore()
const { can } = usePermissions()
const { requireCompanyId } = useCompanyScope()
const toast = useToast()
const audit = useAuditLog()

if (!can('users.view')) {
  throw createError({ statusCode: 403, statusMessage: 'ليس لديك صلاحية عرض المستخدمين' })
}

const search = ref('')
const loading = ref(true)
const saving = ref(false)
const error = ref<string | null>(null)
const users = ref<ProfileWithRoles[]>([])
const roles = ref<Role[]>([])

const showCreate = ref(false)
const editing = ref<ProfileWithRoles | null>(null)
const showEdit = computed({
  get: () => !!editing.value,
  set: (v: boolean) => { if (!v) editing.value = null },
})

/** يُعرض مرة واحدة بعد الإنشاء ثم يُمسح — لا يُعاد إظهار كلمة المرور */
const createdCredentials = ref<{ email: string, password: string, name: string } | null>(null)
const showCredentials = computed({
  get: () => !!createdCredentials.value,
  set: (v: boolean) => { if (!v) createdCredentials.value = null },
})

const createForm = reactive({
  name: '',
  email: '',
  password: '',
  roleIds: [] as string[],
})

const editForm = reactive({
  name: '',
  roleIds: [] as string[],
})

const filteredUsers = computed(() => {
  const q = search.value.trim().toLowerCase()
  if (!q) return users.value
  return users.value.filter(u =>
    (u.name || '').toLowerCase().includes(q)
    || u.email.toLowerCase().includes(q),
  )
})

async function loadRoles() {
  const { data, error: err } = await client.from('roles').select('*').order('name')
  if (err) throw err
  roles.value = data || []
}

async function loadUsers() {
  const companyId = requireCompanyId()

  const { data, error: err } = await client
    .from('profiles')
    .select('*, company:companies(id, code, name, is_demo)')
    .eq('company_id', companyId)
    .order('created_at', { ascending: false })

  if (err) throw err

  const profiles = (data || []) as ProfileWithRoles[]
  const ids = profiles.map(p => p.id)

  let roleRows: Array<{ user_id: string, role_id: string, roles: Role | Role[] | null }> = []
  if (ids.length) {
    const { data: ur, error: urErr } = await client
      .from('user_roles')
      .select('user_id, role_id, roles(*)')
      .in('user_id', ids)
    if (urErr) throw urErr
    roleRows = (ur || []) as typeof roleRows
  }

  const byUser = new Map<string, ProfileWithRoles['user_roles']>()
  for (const row of roleRows) {
    const role = Array.isArray(row.roles) ? row.roles[0] : row.roles
    const list = byUser.get(row.user_id) || []
    list.push({ role_id: row.role_id, roles: role || null })
    byUser.set(row.user_id, list)
  }

  users.value = profiles.map(p => ({
    ...p,
    user_roles: byUser.get(p.id) || [],
  }))
}

async function refresh() {
  loading.value = true
  error.value = null
  try {
    await Promise.all([loadRoles(), loadUsers()])
  }
  catch (e: unknown) {
    error.value = e instanceof Error ? e.message : 'تعذر تحميل البيانات'
  }
  finally {
    loading.value = false
  }
}

function roleNames(user: ProfileWithRoles) {
  return (user.user_roles || [])
    .map(ur => ur.roles?.description || ur.roles?.name)
    .filter(Boolean)
    .join('، ') || '—'
}

function openEdit(user: ProfileWithRoles) {
  editing.value = user
  editForm.name = user.name || ''
  editForm.roleIds = (user.user_roles || []).map(ur => ur.role_id)
}

async function createUser() {
  if (!can('users.update')) {
    error.value = 'ليس لديك صلاحية إضافة مستخدم'
    return
  }

  const password = createForm.password
  if (!password || password.length < 8) {
    error.value = 'كلمة المرور يجب أن تكون 8 أحرف على الأقل'
    return
  }

  saving.value = true
  error.value = null
  try {
    const email = createForm.email.trim()
    const name = createForm.name.trim()
    const data = await $fetch<{ ok?: boolean, error?: string, userId?: string }>('/api/users/create', {
      method: 'POST',
      body: {
        name,
        email,
        password,
        roleIds: createForm.roleIds,
        companyId: requireCompanyId(),
      },
    })
    if (data?.error) throw new Error(data.error)

    createdCredentials.value = { email, password, name }
    showCreate.value = false
    createForm.name = ''
    createForm.email = ''
    createForm.password = ''
    createForm.roleIds = []
    toast.success('تم إنشاء المستخدم — انسخ بيانات الدخول الآن')
    await loadUsers()
  }
  catch (e: unknown) {
    error.value = e instanceof Error ? e.message : 'فشل إنشاء المستخدم'
  }
  finally {
    saving.value = false
  }
}

async function saveEdit() {
  if (!editing.value || !can('users.update')) return
  saving.value = true
  error.value = null
  try {
    const userId = editing.value.id
    const old = {
      name: editing.value.name,
      roleIds: (editing.value.user_roles || []).map(ur => ur.role_id),
    }

    const { error: updErr } = await client
      .from('profiles')
      .update({ name: editForm.name.trim(), updated_at: new Date().toISOString() })
      .eq('id', userId)
      .eq('company_id', requireCompanyId())
    if (updErr) throw updErr

    if (can('users.manage_roles')) {
      const { error: rpcErr } = await client.rpc('replace_user_roles', {
        p_user_id: userId,
        p_role_ids: editForm.roleIds,
      })
      if (rpcErr) throw rpcErr
    }

    await audit.write('profiles', userId, 'update', old, {
      name: editForm.name.trim(),
      roleIds: editForm.roleIds,
    })

    editing.value = null
    toast.success('تم حفظ التعديلات')
    await loadUsers()
  }
  catch (e: unknown) {
    error.value = e instanceof Error ? e.message : 'فشل حفظ التعديلات'
  }
  finally {
    saving.value = false
  }
}

async function deactivateUser(user: ProfileWithRoles) {
  if (!can('users.delete')) {
    error.value = 'ليس لديك صلاحية إيقاف المستخدمين'
    return
  }
  if (user.id === auth.profile?.id) {
    error.value = 'لا يمكنك إيقاف حسابك الحالي'
    return
  }
  if (!user.is_active) return

  saving.value = true
  error.value = null
  try {
    const { data, error: err } = await client
      .from('profiles')
      .update({ is_active: false, updated_at: new Date().toISOString() })
      .eq('id', user.id)
      .eq('company_id', requireCompanyId())
      .select('id, email, is_active, company_id')
      .maybeSingle()
    if (err) throw err
    if (!data) throw new Error('لم يتم إيقاف المستخدم — تحقق من الصلاحيات والشركة')

    await audit.write('profiles', user.id, 'deactivate', { is_active: true }, { is_active: false })
    toast.success('تم إيقاف المستخدم')
    await loadUsers()
  }
  catch (e: unknown) {
    error.value = e instanceof Error ? e.message : 'فشل إيقاف المستخدم'
  }
  finally {
    saving.value = false
  }
}

async function reactivateUser(user: ProfileWithRoles) {
  if (!can('users.update') && !can('users.delete')) return
  if (user.is_active) return
  saving.value = true
  error.value = null
  try {
    const { error: err } = await client
      .from('profiles')
      .update({ is_active: true, updated_at: new Date().toISOString() })
      .eq('id', user.id)
      .eq('company_id', requireCompanyId())
    if (err) throw err

    await audit.write('profiles', user.id, 'reactivate', { is_active: false }, { is_active: true })
    toast.success('تم تفعيل المستخدم')
    await loadUsers()
  }
  catch (e: unknown) {
    error.value = e instanceof Error ? e.message : 'فشل تفعيل المستخدم'
  }
  finally {
    saving.value = false
  }
}

async function sendResetLink(user: ProfileWithRoles) {
  if (!can('users.update')) return
  if (user.company_id !== requireCompanyId()) {
    error.value = 'ممنوع إرسال رابط لشركة أخرى'
    return
  }
  saving.value = true
  error.value = null
  try {
    const redirectTo = `${window.location.origin}/reset-password`
    const { error: err } = await client.auth.resetPasswordForEmail(user.email, { redirectTo })
    if (err) throw err

    await audit.write('profiles', user.id, 'password_reset_link', null, { email: user.email })
    toast.success(`تم إرسال رابط إعادة التعيين إلى ${user.email}`)
  }
  catch (e: unknown) {
    error.value = e instanceof Error ? e.message : 'فشل إرسال رابط إعادة التعيين'
  }
  finally {
    saving.value = false
  }
}

async function copyCredentials() {
  if (!createdCredentials.value || !import.meta.client) return
  const text = `البريد: ${createdCredentials.value.email}\nكلمة المرور: ${createdCredentials.value.password}`
  try {
    await navigator.clipboard.writeText(text)
    toast.success('تم نسخ بيانات الدخول')
  }
  catch {
    toast.info('انسخ البيانات يدويًا قبل الإغلاق')
  }
}

function dismissCredentials() {
  createdCredentials.value = null
}

onMounted(refresh)
</script>

<template>
  <div>
    <AppHeader title="المستخدمون" subtitle="إنشاء الحسابات مباشرة بكلمة مرور — أرسلها للمستخدم بنفسك" />

    <main class="space-y-4 p-6">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <UiAppInput
          v-model="search"
          placeholder="بحث بالاسم أو البريد..."
          class="max-w-sm"
        />
        <Can permission="users.update">
          <UiAppButton @click="showCreate = true">إضافة مستخدم</UiAppButton>
        </Can>
      </div>

      <p v-if="error" class="rounded-md bg-danger-bg px-3 py-2 text-sm text-danger">{{ error }}</p>

      <UiAppTable
        :loading="loading"
        :empty="!loading && !filteredUsers.length"
        :col-span="6"
        empty-text="لا يوجد مستخدمون"
      >
        <template #head>
          <tr>
            <th>الاسم</th>
            <th>البريد</th>
            <th>الشركة</th>
            <th>الأدوار</th>
            <th>الحالة</th>
            <th>إجراءات</th>
          </tr>
        </template>
        <tr v-for="user in filteredUsers" :key="user.id">
          <td class="font-medium">{{ user.name || '—' }}</td>
          <td>{{ user.email }}</td>
          <td>{{ user.company?.name || '—' }}</td>
          <td>{{ roleNames(user) }}</td>
          <td>
            <span :class="user.is_active ? 'badge-success' : 'badge-danger'">
              {{ user.is_active ? 'نشط' : 'موقوف' }}
            </span>
          </td>
          <td>
            <div class="flex flex-wrap gap-2">
              <Can permission="users.update">
                <button type="button" class="btn-ghost px-2 py-1 text-xs" @click="openEdit(user)">
                  تعديل
                </button>
              </Can>
              <Can permission="users.update">
                <button
                  type="button"
                  class="btn-ghost px-2 py-1 text-xs"
                  :disabled="saving"
                  @click="sendResetLink(user)"
                >
                  رابط إعادة التعيين
                </button>
              </Can>
              <Can permission="users.delete">
                <button
                  v-if="user.is_active"
                  type="button"
                  class="btn-ghost px-2 py-1 text-xs text-danger"
                  :disabled="user.id === auth.profile?.id || saving"
                  @click="deactivateUser(user)"
                >
                  إيقاف
                </button>
              </Can>
              <Can any="['users.update', 'users.delete']">
                <button
                  v-if="!user.is_active"
                  type="button"
                  class="btn-ghost px-2 py-1 text-xs"
                  :disabled="saving"
                  @click="reactivateUser(user)"
                >
                  تفعيل
                </button>
              </Can>
            </div>
          </td>
        </tr>
      </UiAppTable>
    </main>

    <UiAppModal v-model="showCreate" title="إضافة مستخدم جديد">
      <form class="space-y-3" @submit.prevent="createUser">
        <UiAppInput v-model="createForm.name" label="الاسم" required />
        <UiAppInput v-model="createForm.email" label="البريد" type="email" required />
        <UiAppInput
          v-model="createForm.password"
          label="كلمة المرور (8 أحرف على الأقل)"
          type="password"
          required
          minlength="8"
          autocomplete="new-password"
        />
        <p class="text-xs text-muted">
          بعد الإنشاء ستظهر بيانات الدخول مرة واحدة فقط لنسخها وإرسالها للمستخدم بنفسك. النظام لا يرسل دعوات بالبريد.
        </p>
        <div>
          <p class="label">الأدوار</p>
          <div class="max-h-40 space-y-2 overflow-y-auto rounded-md border border-border p-3">
            <label v-for="role in roles" :key="role.id" class="flex items-center gap-2 text-sm">
              <input v-model="createForm.roleIds" type="checkbox" :value="role.id">
              <span>{{ role.description || role.name }}</span>
            </label>
          </div>
        </div>
        <div class="flex justify-end gap-2 pt-2">
          <UiAppButton variant="ghost" type="button" @click="showCreate = false">إلغاء</UiAppButton>
          <UiAppButton type="submit" :loading="saving">إنشاء</UiAppButton>
        </div>
      </form>
    </UiAppModal>

    <UiAppModal v-model="showCredentials" title="بيانات الدخول — مرة واحدة فقط" size="sm">
      <div v-if="createdCredentials" class="space-y-3">
        <p class="rounded-md bg-amber-bg px-3 py-2 text-sm text-amber">
          انسخ هذه البيانات الآن وأرسلها للمستخدم. لن تظهر كلمة المرور مرة أخرى.
        </p>
        <div class="rounded-md border border-border bg-primary-50/40 p-3 font-mono text-sm space-y-2">
          <p><span class="text-muted">الاسم:</span> {{ createdCredentials.name }}</p>
          <p><span class="text-muted">البريد:</span> {{ createdCredentials.email }}</p>
          <p><span class="text-muted">كلمة المرور:</span> {{ createdCredentials.password }}</p>
        </div>
        <div class="flex justify-end gap-2">
          <UiAppButton variant="secondary" type="button" @click="copyCredentials">نسخ</UiAppButton>
          <UiAppButton type="button" @click="dismissCredentials">تم — أغلق</UiAppButton>
        </div>
      </div>
    </UiAppModal>

    <UiAppModal v-model="showEdit" title="تعديل مستخدم">
      <form v-if="editing" class="space-y-3" @submit.prevent="saveEdit">
        <UiAppInput :model-value="editing.email" label="البريد" disabled />
        <UiAppInput v-model="editForm.name" label="الاسم" required />
        <Can permission="users.manage_roles">
          <div>
            <p class="label">الأدوار</p>
            <div class="max-h-40 space-y-2 overflow-y-auto rounded-md border border-border p-3">
              <label v-for="role in roles" :key="role.id" class="flex items-center gap-2 text-sm">
                <input v-model="editForm.roleIds" type="checkbox" :value="role.id">
                <span>{{ role.description || role.name }}</span>
              </label>
            </div>
          </div>
        </Can>
        <div class="flex justify-end gap-2 pt-2">
          <UiAppButton variant="ghost" type="button" @click="editing = null">إلغاء</UiAppButton>
          <UiAppButton type="submit" :loading="saving">حفظ</UiAppButton>
        </div>
      </form>
    </UiAppModal>
  </div>
</template>

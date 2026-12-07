<script setup lang="ts">
import type { Role } from '~/types/auth'

const client = useSupabaseClient()
const { can, canAny } = usePermissions()
const { requireCompanyId } = useCompanyScope()
const toast = useToast()
const audit = useAuditLog()

if (!canAny('roles.manage', 'roles.update', 'roles.create', 'users.view')) {
  throw createError({ statusCode: 403, statusMessage: 'ليس لديك صلاحية عرض الأدوار' })
}

const loading = ref(true)
const saving = ref(false)
const error = ref<string | null>(null)
const roles = ref<Array<Role & { users_count: number, permissions_count: number }>>([])

const showCreate = ref(false)
const showDelete = ref(false)
const createForm = reactive({ name: '', description: '' })
const deleting = ref<Role | null>(null)

function openDelete(role: Role) {
  deleting.value = role
  showDelete.value = true
}

function closeDelete() {
  showDelete.value = false
  deleting.value = null
}

async function load() {
  loading.value = true
  error.value = null
  try {
    const { data: roleRows, error: rolesErr } = await client.from('roles').select('*').order('name')
    if (rolesErr) throw rolesErr

    const list = roleRows || []
    const enriched = await Promise.all(list.map(async (role) => {
      const [{ count: usersCount }, { count: permsCount }] = await Promise.all([
        client.from('user_roles').select('*', { count: 'exact', head: true }).eq('role_id', role.id),
        client.from('role_permissions').select('*', { count: 'exact', head: true }).eq('role_id', role.id),
      ])
      return {
        ...role,
        users_count: usersCount || 0,
        permissions_count: permsCount || 0,
      }
    }))

    roles.value = enriched
  }
  catch (e: unknown) {
    error.value = e instanceof Error ? e.message : 'تعذر تحميل الأدوار'
  }
  finally {
    loading.value = false
  }
}

async function createRole() {
  if (!can('roles.create')) return
  const name = createForm.name.trim().toLowerCase()
  const description = createForm.description.trim()
  if (!name) {
    error.value = 'اسم الدور مطلوب'
    return
  }
  if (name === 'admin') {
    error.value = 'اسم admin محجوز ولا يمكن إنشاء دور مخصص به'
    return
  }

  saving.value = true
  error.value = null
  try {
    const companyId = requireCompanyId()
    const { data, error: err } = await client
      .from('roles')
      .insert({
        name,
        description: description || null,
        is_system: false,
        company_id: companyId,
        updated_at: new Date().toISOString(),
      })
      .select('*')
      .maybeSingle()
    if (err) throw err
    if (!data) throw new Error('لم يُنشأ الدور')

    await audit.write('roles', data.id, 'create', null, {
      name: data.name,
      description: data.description,
      is_system: false,
    }, companyId)

    showCreate.value = false
    createForm.name = ''
    createForm.description = ''
    toast.success('تم إنشاء الدور')
    await load()
  }
  catch (e: unknown) {
    error.value = e instanceof Error ? e.message : 'فشل إنشاء الدور'
  }
  finally {
    saving.value = false
  }
}

async function confirmDelete() {
  if (!deleting.value || !can('roles.delete')) return
  if (deleting.value.is_system) {
    error.value = 'لا يمكن حذف دور نظامي'
    return
  }

  saving.value = true
  error.value = null
  try {
    const role = deleting.value
    const { error: err } = await client.from('roles').delete().eq('id', role.id)
    if (err) throw err

    await audit.write('roles', role.id, 'delete', {
      name: role.name,
      description: role.description,
      is_system: role.is_system,
    }, null, role.company_id)

    closeDelete()
    toast.success('تم حذف الدور')
    await load()
  }
  catch (e: unknown) {
    error.value = e instanceof Error ? e.message : 'فشل حذف الدور'
  }
  finally {
    saving.value = false
  }
}

onMounted(load)
</script>

<template>
  <div>
    <AppHeader title="الأدوار والصلاحيات" subtitle="الأدوار النظامية لا تُحذف ولا يُغيَّر اسمها" />
    <main class="space-y-4 p-6">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <p class="text-sm text-muted">كل شركة ترى أدوارها فقط</p>
        <UiAppButton v-can="'roles.create'" @click="showCreate = true">إنشاء دور</UiAppButton>
      </div>

      <p v-if="error" class="rounded-md bg-danger-bg px-3 py-2 text-sm text-danger">{{ error }}</p>

      <UiAppTable :loading="loading" :empty="!loading && !roles.length" :col-span="6" empty-text="لا توجد أدوار">
        <template #head>
          <tr>
            <th>الدور</th>
            <th>الوصف</th>
            <th>المستخدمون</th>
            <th>الصلاحيات</th>
            <th>النوع</th>
            <th />
          </tr>
        </template>
        <tr v-for="role in roles" :key="role.id">
          <td class="font-mono text-sm font-medium">{{ role.name }}</td>
          <td>{{ role.description || '—' }}</td>
          <td class="font-mono">{{ role.users_count }}</td>
          <td class="font-mono">{{ role.permissions_count }}</td>
          <td>
            <span :class="role.is_system ? 'badge-muted' : 'badge-success'">
              {{ role.is_system ? 'نظامي' : 'مخصص' }}
            </span>
          </td>
          <td>
            <div class="flex flex-wrap gap-2">
              <NuxtLink
                v-if="can('roles.update') || can('roles.manage')"
                :to="`/roles/${role.id}`"
                class="btn-ghost px-2 py-1 text-xs"
              >
                التفاصيل
              </NuxtLink>
              <button
                v-if="can('roles.delete') && !role.is_system"
                type="button"
                class="btn-ghost px-2 py-1 text-xs text-danger"
                @click="openDelete(role)"
              >
                حذف
              </button>
            </div>
          </td>
        </tr>
      </UiAppTable>
    </main>

    <UiAppModal v-model="showCreate" title="إنشاء دور مخصص">
      <form class="space-y-3" @submit.prevent="createRole">
        <UiAppInput v-model="createForm.name" label="الاسم البرمجي (إنجليزي)" required placeholder="ops_lead" />
        <UiAppInput v-model="createForm.description" label="الوصف" placeholder="قائد العمليات" />
        <p class="text-xs text-muted">الاسم admin محجوز. الدور يُنشأ كـ is_system=false داخل شركتك فقط.</p>
        <div class="flex justify-end gap-2 pt-2">
          <UiAppButton variant="ghost" type="button" @click="showCreate = false">إلغاء</UiAppButton>
          <UiAppButton type="submit" :loading="saving">إنشاء</UiAppButton>
        </div>
      </form>
    </UiAppModal>

    <UiAppModal v-model="showDelete" :title="deleting ? `حذف الدور ${deleting.name}` : 'حذف'">
      <p class="text-sm text-muted">
        هل أنت متأكد من حذف الدور؟ لا يمكن التراجع. الأدوار المرتبطة بمستخدمين قد تفشل إن وُجدت قيود.
      </p>
      <template #footer>
        <UiAppButton variant="ghost" @click="closeDelete">إلغاء</UiAppButton>
        <UiAppButton variant="danger" :loading="saving" @click="confirmDelete">تأكيد الحذف</UiAppButton>
      </template>
    </UiAppModal>
  </div>
</template>
